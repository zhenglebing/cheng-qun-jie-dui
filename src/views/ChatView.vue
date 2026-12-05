<script setup>
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'
import { streamAnswer, suggestFollowUps, hasServerProxy } from '@/services/api'
import { renderMarkdown } from '@/utils/markdown'
import { showToast } from '@/utils/toast'

const route = useRoute()
const router = useRouter()
const store = useSessionStore()

const docId = ref(route.params.docId || store.activeDocId || '')
const doc = computed(() => store.docs.find((d) => d.id === docId.value) || null)
const convId = ref('')
const draft = ref('')
const streaming = ref(false)
const convOpen = ref(false)
const bodyEl = ref(null)
const composerEl = ref(null)

const conv = computed(() => store.conversations.find((c) => c.id === convId.value) || null)
const messages = computed(() => conv.value?.messages || [])
const convList = computed(() => store.conversations.filter((c) => c.docId === docId.value))
const commands = computed(() => store.templates.filter((t) => t.enabled))
const MAX_QUESTION_CHARS = 2_000

// 一轮问答 = 一条 user + 一条 assistant，列表按轮次显示，避免「4 条」被读成「4 个考点」
const roundCount = (c) => Math.max(1, Math.ceil(c.messages.length / 2))

const lastAiId = computed(() => {
  for (let i = messages.value.length - 1; i >= 0; i--) {
    if (messages.value[i].role === 'assistant') return messages.value[i].id
  }
  return ''
})

const followUps = computed(() => {
  if (streaming.value || !doc.value) return []
  const last = messages.value.find((m) => m.id === lastAiId.value)
  if (!last || !last.text) return []
  return suggestFollowUps(doc.value, last.text, 3)
})

const quickTips = [
  '先提炼考点，确认这一章在讲什么',
  '再生成习题，检验自己是否记住',
  '卡住的概念直接提问，答案会指回原文',
]

function ensureConversation() {
  const qc = route.query.c
  if (typeof qc === 'string' && store.conversations.some((c) => c.id === qc && c.docId === docId.value)) {
    convId.value = qc
    return
  }
  if (convId.value && store.conversations.some((c) => c.id === convId.value)) return
  const first = convList.value[0]
  if (first) { convId.value = first.id; return }
  const created = store.createConversation(docId.value, '新会话')
  convId.value = created.id
}

function newConversation() {
  const created = store.createConversation(docId.value, '新会话')
  convId.value = created.id
  convOpen.value = false
  router.replace({ name: 'chat', params: { docId: docId.value }, query: { c: created.id } })
  nextTick(scrollBottom)
}

function switchConversation(id) {
  convId.value = id
  convOpen.value = false
  router.replace({ name: 'chat', params: { docId: docId.value }, query: { c: id } })
  nextTick(scrollBottom)
}

function scrollBottom() {
  const el = bodyEl.value
  if (el) el.scrollTop = el.scrollHeight
}

async function send(text, command) {
  const question = (text || '').trim()
  if (!doc.value) return
  if (!question && !command) return
  if (question.length > MAX_QUESTION_CHARS) {
    showToast(`问题最多 ${MAX_QUESTION_CHARS.toLocaleString()} 个字符`, 'error')
    return
  }
  if (streaming.value) { showToast('正在生成，稍等一下', 'info'); return }

  ensureConversation()
  const shown = question || command

  // 上一轮的回答用于承接「说得更具体」这类追问
  const lastAnswer = [...messages.value]
    .reverse()
    .find((m) => m.role === 'assistant' && m.text)?.text || ''

  store.appendMessage(convId.value, { role: 'user', text: shown })
  store.appendMessage(convId.value, { role: 'assistant', text: '', streaming: true })

  draft.value = ''
  streaming.value = true
  if (composerEl.value) composerEl.value.style.height = '24px'
  await nextTick(scrollBottom)

  const target = store.conversations.find((c) => c.id === convId.value)
  if (!target) {
    streaming.value = false
    showToast('会话已不存在，请重新打开', 'error')
    return
  }
  const last = target.messages[target.messages.length - 1]
  const started = Date.now()
  let buffer = ''
  let answerMode = 'mock'
  let reportedTokens = null
  let tokenSource = 'estimated'

  try {
    for await (const chunk of streamAnswer({
      doc: doc.value, command, question, lastAnswer,
      agentConfig: store.agentConfig,
      onMode: (mode) => { answerMode = mode },
      onUsage: (tokens, source) => { reportedTokens = tokens; tokenSource = source },
    })) {
      buffer += chunk
      last.text = buffer
      await nextTick(scrollBottom)
    }
    last.streaming = false
    store.logCall({
      docId: docId.value,
      docName: doc.value.name,
      type: command || '自由提问',
      chars: shown.length,
      tokens: tokenSource === 'cached' ? 0 : reportedTokens ?? Math.ceil(buffer.length * 1.4),
      tokenSource,
      latency: Date.now() - started,
      status: 'success',
      mode: answerMode,
    })
    if (hasServerProxy && answerMode === 'mock') {
      showToast('服务端暂不可用，已切换到本地模拟回答', 'info', 3200)
    }
  } catch (err) {
    last.streaming = false
    last.text = buffer || `生成失败：${err.message || '未知错误'}`
    store.logCall({
      docId: docId.value, docName: doc.value?.name || '',
      type: command || '自由提问', chars: shown.length, tokens: 0,
      latency: Date.now() - started, status: 'error', mode: answerMode,
    })
    showToast('生成中断，已保留已有内容', 'error')
  } finally {
    streaming.value = false
    store.persist()
    await nextTick(scrollBottom)
  }
}

function onEnter(e) {
  if (e.isComposing) return
  if (e.shiftKey) return
  e.preventDefault()
  send(draft.value)
}

function autoGrow(e) {
  const el = e.target
  el.style.height = '24px'
  el.style.height = Math.min(el.scrollHeight, 140) + 'px'
}

async function copyAll() {
  if (!conv.value) return
  const md = conv.value.messages
    .map((m) => (m.role === 'user' ? `**问**：${m.text}` : m.text))
    .join('\n\n---\n\n')
  try {
    await navigator.clipboard.writeText(md)
    showToast('已复制到剪贴板', 'success')
  } catch {
    const fallback = document.createElement('textarea')
    fallback.value = md
    fallback.setAttribute('readonly', '')
    fallback.style.position = 'fixed'
    fallback.style.opacity = '0'
    document.body.append(fallback)
    fallback.select()
    const copied = document.execCommand('copy')
    fallback.remove()
    showToast(copied ? '已复制到剪贴板' : '浏览器不允许剪贴板访问', copied ? 'success' : 'error')
  }
}

function exportMd() {
  if (!conv.value) return
  const md = [
    `# ${conv.value.title}`,
    '',
    `> 材料：${doc.value?.name || conv.value.docName}　导出于 ${new Date().toLocaleString('zh-CN')}`,
    '',
    ...conv.value.messages.map((m) => (m.role === 'user' ? `## 提问\n\n${m.text}` : `## 回答\n\n${m.text}`)),
  ].join('\n')
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const safeName = (conv.value.title || '复习记录').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80)
  a.download = `${safeName}.md`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  showToast('已导出 Markdown', 'success')
}

const timeOf = (ts) => new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })

onMounted(() => {
  if (!doc.value) return
  ensureConversation()
  nextTick(scrollBottom)
})

watch(() => [route.params.docId, route.query.c], ([id]) => {
  const nextId = id || store.activeDocId || ''
  const changedDoc = nextId !== docId.value
  docId.value = nextId
  convId.value = ''
  if (doc.value) {
    if (changedDoc) store.setActiveDoc(nextId)
    ensureConversation()
  }
  nextTick(scrollBottom)
})
</script>

<template>
  <div v-if="!doc" class="page page-narrow">
    <div class="card">
      <div class="empty">
        <AppIcon name="file" :size="26" />
        <p class="empty-title">还没有选择材料</p>
        <p class="tiny">先去工作台上传一份讲义，再回来提问</p>
        <RouterLink class="btn btn-primary btn-sm" to="/workbench" style="margin-top: 8px">去上传</RouterLink>
      </div>
    </div>
  </div>

  <div v-else class="chat-layout">
    <aside class="conv-panel" :class="{ 'is-open': convOpen }" aria-label="会话列表">
      <button class="btn btn-secondary btn-block" @click="newConversation">
        <AppIcon name="plus" :size="15" />
        新建对话
      </button>
      <div>
        <button
          v-for="c in convList"
          :key="c.id"
          class="conv-item"
          :class="{ 'is-active': c.id === convId }"
          @click="switchConversation(c.id)"
        >
          <div class="conv-title">{{ c.title }}</div>
          <div class="conv-time" :title="`共 ${c.messages.length} 条消息`">
            {{ roundCount(c) }} 轮 · {{ timeOf(c.updatedAt) }}
          </div>
        </button>
        <p v-if="!convList.length" class="tiny dim" style="padding: 8px 12px">还没有会话</p>
      </div>
    </aside>

    <section class="chat-main">
      <header class="chat-head">
        <div style="display: flex; align-items: center; gap: 10px; min-width: 0">
          <button class="btn btn-ghost btn-sm conv-toggle" aria-label="会话列表" :aria-expanded="convOpen" @click="convOpen = !convOpen">
            <AppIcon name="menu" :size="16" />
          </button>
          <div style="min-width: 0">
            <div style="font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
              {{ doc.name }}
            </div>
            <div class="tiny dim">{{ doc.chars }} 字符 · {{ hasServerProxy ? '已配置服务端代理' : '本地模拟' }}</div>
          </div>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-secondary btn-sm" :disabled="!messages.length" @click="copyAll">
            <AppIcon name="copy" :size="14" />
            复制
          </button>
          <button class="btn btn-secondary btn-sm" :disabled="!messages.length" @click="exportMd">
            <AppIcon name="download" :size="14" />
            导出
          </button>
        </div>
      </header>

      <div ref="bodyEl" class="chat-body">
        <div class="chat-thread">
          <div v-if="!messages.length" class="chat-empty">
            <div class="empty" style="padding: 32px 20px">
              <span class="bubble-avatar" style="background: var(--primary); color: #fff; width: 36px; height: 36px; border-radius: 10px">
                <AppIcon name="sparkles" :size="18" />
              </span>
              <p class="empty-title" style="margin-top: 6px">材料已就绪，选一条开始</p>
              <p class="tiny">也可以直接在下面输入问题</p>
            </div>

            <div class="quick-grid">
              <button
                v-for="t in commands"
                :key="t.id"
                class="quick-card"
                @click="send('', t.command)"
              >
                <span class="quick-icon"><AppIcon :name="t.command === '考点提炼' ? 'list' : t.command === '习题生成' ? 'book' : 'message'" :size="17" /></span>
                <span>
                  <strong>{{ t.name }}</strong>
                  <small>{{ t.desc }}</small>
                </span>
              </button>
            </div>

            <div class="tips">
              <span v-for="(tip, i) in quickTips" :key="i" class="tip-line">
                <span class="tip-dot">{{ i + 1 }}</span>{{ tip }}
              </span>
            </div>
          </div>

          <template v-for="m in messages" :key="m.id">
            <div
              class="bubble"
              :class="m.role === 'user' ? 'bubble-user' : 'bubble-ai'"
            >
              <span class="bubble-avatar">{{ m.role === 'user' ? '我' : 'AI' }}</span>
              <div class="bubble-content">
                <template v-if="m.role === 'user'">{{ m.text }}</template>
                <template v-else>
                  <div class="md" v-html="renderMarkdown(m.text || (m.streaming ? '正在分析材料…' : ''))"></div>
                  <span v-if="m.streaming" class="caret"></span>
                </template>
              </div>
            </div>

            <div
              v-if="m.role === 'assistant' && m.id === lastAiId && followUps.length && !streaming"
              class="follow-ups"
            >
              <span class="follow-label">接着问</span>
              <button
                v-for="q in followUps"
                :key="q"
                class="follow-chip"
                :disabled="streaming"
                @click="send(q)"
              >{{ q }}</button>
            </div>
          </template>
        </div>
      </div>

      <div class="composer">
        <div class="composer-inner">
          <div class="composer-box">
            <textarea
              ref="composerEl"
              v-model="draft"
              rows="1"
              :maxlength="MAX_QUESTION_CHARS"
              placeholder="问一个具体问题，答案会指回材料原文"
              @keydown.enter="onEnter"
              @input="autoGrow"
            ></textarea>
            <button class="btn btn-primary btn-sm" :disabled="streaming || !draft.trim()" @click="send(draft)">
              <AppIcon name="send" :size="15" />
            </button>
          </div>
          <p class="composer-tip">Enter 发送，Shift + Enter 换行　·　答案只依据当前材料</p>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.conv-toggle { display: none; }
.quick-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 4px; }
.quick-card {
  display: flex; gap: 12px; align-items: flex-start; text-align: left;
  padding: 14px 16px; border: 1px solid var(--line); border-radius: 11px;
  background: #fff; transition: border-color .15s, box-shadow .15s, transform .1s;
}
.quick-card:hover { border-color: var(--primary); box-shadow: var(--shadow); }
.quick-card:active { transform: translateY(1px); }
.quick-card strong { display: block; font-size: 13px; font-weight: 600; margin-bottom: 2px; }
.quick-card small { display: block; font-size: 11.5px; color: var(--ink-3); line-height: 1.5; }
.quick-icon {
  width: 30px; height: 30px; border-radius: 8px; flex-shrink: 0;
  display: grid; place-items: center; background: var(--primary-soft); color: var(--primary);
}
.tips { margin-top: 18px; display: flex; flex-direction: column; gap: 8px; }

.follow-ups {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  margin: -12px 0 -6px 38px;
}
.follow-label { font-size: 11.5px; color: var(--ink-3); flex-shrink: 0; }
.follow-chip {
  padding: 6px 12px; border-radius: 999px; border: 1px solid var(--line);
  background: #fff; font-size: 12.5px; color: var(--primary); text-align: left;
  transition: border-color .15s, background .15s;
}
.follow-chip:hover { border-color: var(--primary); background: var(--primary-soft); }
.follow-chip:disabled { opacity: .55; cursor: not-allowed; }

@media (max-width: 640px) {
  .follow-ups { margin-left: 0; }
}
.tip-line { display: flex; align-items: center; gap: 9px; font-size: 12.5px; color: var(--ink-2); }
.tip-dot {
  width: 18px; height: 18px; border-radius: 50%; flex-shrink: 0;
  display: grid; place-items: center; font-size: 10.5px; font-weight: 600;
  background: var(--gold-soft); color: var(--gold-ink);
}
.md :deep(h4) { font-size: 14.5px; font-weight: 600; margin: 16px 0 8px; }
.md :deep(h4:first-child) { margin-top: 0; }
.md :deep(h5) { font-size: 13.5px; font-weight: 600; margin: 14px 0 6px; color: var(--primary); }
.md :deep(p) { margin: 6px 0; }
.md :deep(ul) { margin: 6px 0; padding-left: 18px; list-style: disc; }
.md :deep(li) { margin: 3px 0; }
.md :deep(strong) { font-weight: 600; color: var(--ink); }
.md :deep(code) {
  font-family: var(--font-mono); font-size: 12.5px;
  background: #F1F4F5; padding: 1px 5px; border-radius: 4px;
}
.md :deep(.quote) {
  margin: 8px 0; padding: 8px 12px; border-left: 3px solid var(--gold);
  background: var(--gold-soft); border-radius: 0 6px 6px 0;
  font-size: 12.5px; color: #6B5320; white-space: pre-wrap;
}
.md :deep(.num-line) { margin: 7px 0; padding-left: 2px; }

@media (max-width: 1100px) {
  .quick-grid { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 900px) {
  .conv-toggle { display: inline-flex; }
}
@media (max-width: 640px) {
  .quick-grid { grid-template-columns: 1fr; }
}
</style>
