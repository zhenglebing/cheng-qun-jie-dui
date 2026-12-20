<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'
import { streamAnswer, suggestFollowUps, hasServerProxy } from '@/services/api'
import { renderMarkdown } from '@/utils/markdown'
import { showToast } from '@/utils/toast'
import { confirmDialog } from '@/utils/dialog'
import { formatSmartTime, roundCount, roundLabel } from '@/utils/format'

const route = useRoute()
const router = useRouter()
const store = useSessionStore()

const MAX_QUESTION_CHARS = 2000

const docId = ref(route.params.docId || store.activeDocId || '')
const doc = computed(() => store.docs.find((d) => d.id === docId.value) || null)
const convId = ref('')
const draft = ref('')
const streaming = ref(false)
const convOpen = ref(false)
const bodyEl = ref(null)
const composerEl = ref(null)
const nearBottom = ref(true)
const renamingId = ref('')
const renameDraft = ref('')
const renameInput = ref(null)

let activeAbort = null
let stopRequested = false
let disposed = false

const conv = computed(() => store.conversations.find((c) => c.id === convId.value) || null)
const messages = computed(() => conv.value?.messages || [])
// 侧栏按最近活跃排序，继续旧会话后会回到最上面
const convList = computed(() => store.conversations
  .filter((c) => c.docId === docId.value)
  .slice()
  .sort((a, b) => b.updatedAt - a.updatedAt))
const commands = computed(() => store.templates.filter((t) => t.enabled))
const modeLabel = computed(() => (hasServerProxy ? '服务端代理已就绪' : '本地材料检索'))
const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '上午好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
})

const lastAiId = computed(() => {
  for (let i = messages.value.length - 1; i >= 0; i--) {
    if (messages.value[i].role === 'assistant') return messages.value[i].id
  }
  return ''
})

const lastUserMessage = computed(() => {
  for (let i = messages.value.length - 1; i >= 0; i--) {
    if (messages.value[i].role === 'user') return messages.value[i]
  }
  return null
})

const followUps = computed(() => {
  if (streaming.value || !doc.value) return []
  const last = messages.value.find((m) => m.id === lastAiId.value)
  if (!last || !last.text) return []
  return suggestFollowUps(doc.value, last.text, 3)
})

const showScrollBtn = computed(() => !nearBottom.value && messages.value.length > 0)
const showCharCount = computed(() => draft.value.length >= MAX_QUESTION_CHARS * 0.8)

const quickTips = [
  '先提炼考点，确认这一章在讲什么',
  '再生成习题，检验自己是否记住',
  '卡住的概念直接提问，答案会指回原文',
]

function iconOf(command) {
  if (command === '考点提炼') return 'list'
  if (command === '习题生成') return 'book'
  if (command === '章节小结') return 'layers'
  return 'message'
}

function ensureConversation() {
  if (!doc.value) return
  const qc = route.query.c
  if (typeof qc === 'string' && store.conversations.some((c) => c.id === qc && c.docId === docId.value)) {
    convId.value = qc
    return
  }
  if (convId.value && store.conversations.some((c) => c.id === convId.value && c.docId === docId.value)) return
  const first = convList.value[0]
  if (first) { convId.value = first.id; return }
  const created = store.createConversation(docId.value, '新会话', { reuseEmpty: true })
  convId.value = created.id
}

function syncRoute() {
  if (!docId.value) return
  const cur = typeof route.query.c === 'string' ? route.query.c : ''
  if (route.params.docId === docId.value && cur === convId.value) return
  router.replace({ name: 'chat', params: { docId: docId.value }, query: { c: convId.value } })
}

function newConversation() {
  convOpen.value = false
  if (!doc.value) return
  // 当前已经是空对话时不重复新建，避免侧栏堆出一串「新会话」
  if (conv.value && conv.value.messages.length === 0) return
  const created = store.createConversation(docId.value, '新会话', { reuseEmpty: true })
  if (created.id === convId.value) return
  convId.value = created.id
  draft.value = ''
  if (composerEl.value) composerEl.value.style.height = 'auto'
  syncRoute()
  nextTick(() => scrollBottom(true))
}

function switchConversation(id) {
  if (renamingId.value || id === convId.value) { convOpen.value = false; return }
  convOpen.value = false
  convId.value = id
  syncRoute()
  nextTick(() => scrollBottom(true))
}

function scrollBottom(force = false) {
  const el = bodyEl.value
  if (!el) return
  if (!force && !nearBottom.value) return
  el.scrollTop = el.scrollHeight
  if (force) nearBottom.value = true
}

function onBodyScroll() {
  const el = bodyEl.value
  if (!el) return
  nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 72
}

async function send(text, command, { regenerate = false } = {}) {
  const question = (text || '').trim()
  if (!doc.value) return
  if (!question && !command) return
  if (question.length > MAX_QUESTION_CHARS) {
    showToast(`问题最多 ${MAX_QUESTION_CHARS.toLocaleString()} 个字符`, 'error')
    return
  }
  if (streaming.value) { showToast('正在生成，可以点停止后再发', 'info'); return }

  ensureConversation()
  const shown = question || command
  // 上一轮的回答用于承接「说得更具体」这类追问
  const lastAnswer = [...messages.value]
    .reverse()
    .find((m) => m.role === 'assistant' && m.text)?.text || ''

  if (!regenerate) {
    store.appendMessage(convId.value, { role: 'user', text: shown, ...(command ? { command } : {}) })
  }
  store.appendMessage(convId.value, { role: 'assistant', text: '', streaming: true })

  if (!regenerate) {
    draft.value = ''
    if (composerEl.value) composerEl.value.style.height = 'auto'
  }
  streaming.value = true
  stopRequested = false
  nearBottom.value = true
  await nextTick()
  scrollBottom(true)

  const target = store.conversations.find((c) => c.id === convId.value)
  if (!target) {
    streaming.value = false
    showToast('会话已不存在，请重新打开', 'error')
    return
  }
  const last = target.messages[target.messages.length - 1]
  const started = Date.now()
  const controller = new AbortController()
  activeAbort = controller
  let buffer = ''
  let answerMode = 'mock'
  let reportedTokens = null
  let tokenSource = 'estimated'

  try {
    for await (const chunk of streamAnswer({
      doc: doc.value, command, question, lastAnswer,
      agentConfig: store.agentConfig,
      signal: controller.signal,
      onMode: (mode) => { answerMode = mode },
      onUsage: (tokens, source) => { reportedTokens = tokens; tokenSource = source },
    })) {
      buffer += chunk
      last.text = buffer
      await nextTick()
      scrollBottom()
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
      showToast('服务端暂时不可用，已切换到本地检索回答', 'info', 3200)
    }
  } catch (err) {
    last.streaming = false
    const aborted = controller.signal.aborted || err?.name === 'AbortError'
    if (aborted) {
      last.text = buffer || '已停止生成。可以换个问法，或直接重新提问。'
      store.logCall({
        docId: docId.value, docName: doc.value?.name || '',
        type: command || '自由提问', chars: shown.length, tokens: 0,
        latency: Date.now() - started, status: 'stopped', mode: answerMode,
      })
      if (!disposed) showToast('已停止生成', 'info', 1600)
    } else {
      last.text = buffer || `生成失败：${err?.message || '未知错误'}`
      store.logCall({
        docId: docId.value, docName: doc.value?.name || '',
        type: command || '自由提问', chars: shown.length, tokens: 0,
        latency: Date.now() - started, status: 'error', mode: answerMode,
      })
      if (!disposed) showToast(buffer ? '生成中断，已保留已生成的内容' : '生成失败，请稍后重试', 'error')
    }
  } finally {
    streaming.value = false
    stopRequested = false
    if (activeAbort === controller) activeAbort = null
    store.persist()
    await nextTick()
    scrollBottom()
  }
}

function stopGeneration() {
  if (!streaming.value) return
  stopRequested = true
  activeAbort?.abort()
}

async function regenerate() {
  if (streaming.value || !conv.value) return
  const lastAi = [...messages.value].reverse().find((m) => m.role === 'assistant')
  if (!lastAi) return
  if (!store.dropLastAssistant(convId.value)) return
  const user = lastUserMessage.value
  if (!user) return
  const legacyCommand = store.templates.find((t) => t.command === user.text)?.command || ''
  const command = user.command || legacyCommand
  await send(command ? '' : user.text, command || undefined, { regenerate: true })
}

async function copyText(text, okMessage = '已复制到剪贴板') {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
    await navigator.clipboard.writeText(text)
    showToast(okMessage, 'success')
    return
  } catch {
    const fallback = document.createElement('textarea')
    fallback.value = text
    fallback.setAttribute('readonly', '')
    fallback.style.position = 'fixed'
    fallback.style.opacity = '0'
    document.body.append(fallback)
    fallback.select()
    const copied = document.execCommand('copy')
    fallback.remove()
    showToast(copied ? okMessage : '浏览器不允许剪贴板访问', copied ? 'success' : 'error')
  }
}

function copyAll() {
  const valid = messages.value.filter((m) => m.text)
  if (!valid.length) return
  const md = valid
    .map((m) => (m.role === 'user' ? `**问**：${m.text}` : m.text))
    .join('\n\n---\n\n')
  return copyText(md)
}

function copyMessage(m) {
  if (!m?.text) return
  return copyText(m.text, '已复制这条回答')
}

function exportMd() {
  if (!conv.value) return
  const valid = conv.value.messages.filter((m) => m.text)
  const md = [
    `# ${conv.value.title}`,
    '',
    `> 材料：${doc.value?.name || conv.value.docName}　导出于 ${new Date().toLocaleString('zh-CN')}`,
    '',
    ...valid.map((m) => (m.role === 'user' ? `## 提问\n\n${m.text}` : `## 回答\n\n${m.text}`)),
  ].join('\n')
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const safeName = (conv.value.title || '复习记录').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || '复习记录'
  a.download = `${safeName}.md`
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
  showToast('已导出 Markdown', 'success')
}

function startRename(c) {
  renamingId.value = c.id
  renameDraft.value = c.title
  nextTick(() => {
    renameInput.value?.focus()
    renameInput.value?.select()
  })
}

function commitRename(c) {
  if (renamingId.value !== c.id) return
  const next = renameDraft.value.trim()
  renamingId.value = ''
  if (!next || next === c.title) return
  if (store.renameConversation(c.id, next)) showToast('已重命名', 'success', 1400)
}

function cancelRename() {
  renamingId.value = ''
}

function setRenameInput(el) {
  if (el) renameInput.value = el
}

async function deleteConversation(c) {
  const rounds = roundCount(c)
  const ok = await confirmDialog({
    title: rounds > 0 ? '删除这段对话？' : '删除空对话？',
    message: rounds > 0
      ? `「${c.title}」里的 ${rounds} 轮问答会一并删除，且无法恢复。`
      : `将移除空对话「${c.title}」。`,
    confirmText: '删除',
    danger: true,
  })
  if (!ok) return
  const wasActive = c.id === convId.value
  store.removeConversation(c.id)
  showToast('已删除对话')
  if (wasActive) {
    convId.value = ''
    ensureConversation()
    syncRoute()
    nextTick(() => scrollBottom(true))
  }
}

function onEnter(e) {
  if (e.isComposing || e.keyCode === 229) return
  if (e.shiftKey) return
  e.preventDefault()
  send(draft.value)
}

function autoGrow(e) {
  const el = e.target
  el.style.height = 'auto'
  el.style.height = Math.min(el.scrollHeight, 160) + 'px'
}

onMounted(() => {
  if (!doc.value) return
  ensureConversation()
  if (route.query.c !== convId.value) syncRoute()
  nextTick(() => scrollBottom(true))
})

onBeforeUnmount(() => {
  disposed = true
  stopRequested = true
  activeAbort?.abort()
})

watch(() => [route.params.docId, route.query.c], ([id, c]) => {
  const nextId = typeof id === 'string' && id ? id : store.activeDocId || ''
  const nextConv = typeof c === 'string' ? c : ''
  const changedDoc = nextId !== docId.value
  if (changedDoc) {
    if (streaming.value) stopGeneration()
    docId.value = nextId
    convId.value = ''
    renamingId.value = ''
    if (doc.value) {
      store.setActiveDoc(nextId)
      ensureConversation()
    }
    nextTick(() => scrollBottom(true))
    return
  }
  if (nextConv && nextConv !== convId.value) {
    if (store.conversations.some((x) => x.id === nextConv && x.docId === docId.value)) {
      convId.value = nextConv
    } else {
      ensureConversation()
    }
    nextTick(() => scrollBottom(true))
  }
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
    <div v-if="convOpen" class="conv-backdrop" aria-hidden="true" @click="convOpen = false"></div>

    <aside class="conv-panel" :class="{ 'is-open': convOpen }" aria-label="对话列表">
      <div class="side-head">
        <button class="btn btn-primary btn-block new-chat" type="button" @click="newConversation">
          <AppIcon name="edit" :size="15" />
          新建对话
        </button>
      </div>

      <div class="side-label">
        <span>当前材料的对话</span>
        <span>{{ convList.length }}</span>
      </div>

      <div class="conv-list">
        <div
          v-for="c in convList"
          :key="c.id"
          class="conv-item"
          :class="{ 'is-active': c.id === convId }"
        >
          <template v-if="renamingId === c.id">
            <input
              :ref="setRenameInput"
              v-model="renameDraft"
              class="conv-rename"
              maxlength="40"
              aria-label="重命名对话"
              @keydown.enter.prevent="commitRename(c)"
              @keydown.esc.stop.prevent="cancelRename"
              @blur="commitRename(c)"
            />
          </template>
          <template v-else>
            <button class="conv-main" type="button" :aria-current="c.id === convId ? 'true' : undefined" @click="switchConversation(c.id)">
              <span class="conv-title">{{ c.title }}</span>
              <span class="conv-time">{{ roundLabel(c) }} · {{ formatSmartTime(c.updatedAt) }}</span>
            </button>
            <span class="conv-actions">
              <button class="conv-act" type="button" title="重命名" aria-label="重命名对话" @click="startRename(c)">
                <AppIcon name="edit" :size="13" />
              </button>
              <button class="conv-act is-danger" type="button" title="删除" aria-label="删除对话" @click="deleteConversation(c)">
                <AppIcon name="trash" :size="13" />
              </button>
            </span>
          </template>
        </div>
        <p v-if="!convList.length" class="conv-empty">还没有对话，点上面开始</p>
      </div>

      <div class="side-foot">
        <div class="side-doc">
          <span class="doc-icon"><AppIcon name="file" :size="15" /></span>
          <span class="side-doc-meta">
            <strong>{{ doc.name }}</strong>
            <span>{{ doc.chars }} 字符 · {{ hasServerProxy ? '服务端代理' : '本地检索' }}</span>
          </span>
        </div>
        <RouterLink class="side-link" to="/workbench">
          <AppIcon name="layers" :size="13" />
          切换或上传材料
          <AppIcon name="right" :size="12" />
        </RouterLink>
      </div>
    </aside>

    <section class="chat-main">
      <header class="chat-head">
        <div class="chat-head-left">
          <button
            class="icon-btn conv-toggle"
            type="button"
            aria-label="展开对话列表"
            :aria-expanded="convOpen"
            @click="convOpen = !convOpen"
          >
            <AppIcon name="menu" :size="17" />
          </button>
          <span class="doc-badge"><AppIcon name="file" :size="16" /></span>
          <div class="chat-head-meta">
            <div class="chat-doc-name">{{ doc.name }}</div>
            <div class="chat-doc-sub">
              <span class="mode-dot" :class="hasServerProxy ? 'is-server' : 'is-local'"></span>
              {{ doc.chars }} 字符 · {{ modeLabel }}
            </div>
          </div>
        </div>
        <div class="chat-head-right">
          <button class="btn btn-secondary btn-sm" type="button" title="复制整段对话" :disabled="!messages.length" @click="copyAll">
            <AppIcon name="copy" :size="14" />
            <span>复制</span>
          </button>
          <button class="btn btn-secondary btn-sm" type="button" title="导出 Markdown" :disabled="!messages.length" @click="exportMd">
            <AppIcon name="download" :size="14" />
            <span>导出</span>
          </button>
        </div>
      </header>

      <div ref="bodyEl" class="chat-body" @scroll.passive="onBodyScroll">
        <div class="chat-thread">
          <div v-if="!messages.length" class="chat-welcome">
            <div class="welcome-logo"><AppIcon name="sparkles" :size="24" /></div>
            <h2>{{ greeting }}，想复习什么？</h2>
            <p class="welcome-sub">回答只依据你上传的课程材料，材料没写的会直接说没有，并尽量把结论指回原文。</p>
            <span class="welcome-doc">
              <AppIcon name="file" :size="13" />
              <span>{{ doc.name }} · {{ doc.chars }} 字符</span>
            </span>

            <div v-if="commands.length" class="quick-grid">
              <button
                v-for="t in commands"
                :key="t.id"
                class="quick-card"
                type="button"
                @click="send('', t.command)"
              >
                <span class="quick-icon"><AppIcon :name="iconOf(t.command)" :size="17" /></span>
                <span>
                  <strong>{{ t.name }}</strong>
                  <small>{{ t.desc || t.command }}</small>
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
            <div v-if="m.role === 'user'" class="msg msg-user">
              <div class="msg-user-bubble">{{ m.text }}</div>
            </div>

            <div v-else class="msg msg-ai">
              <span class="msg-avatar"><AppIcon name="sparkles" :size="15" /></span>
              <div class="msg-body">
                <div v-if="m.streaming && !m.text" class="typing">
                  <span class="typing-dots"><i></i><i></i><i></i></span>
                  <span>正在阅读材料…</span>
                </div>
                <template v-else>
                  <div class="md" v-html="renderMarkdown(m.text)"></div>
                  <span v-if="m.streaming" class="caret"></span>
                </template>

                <div v-if="!m.streaming && m.text" class="msg-actions">
                  <button class="msg-act" type="button" title="复制这条回答" @click="copyMessage(m)">
                    <AppIcon name="copy" :size="13" />复制
                  </button>
                  <button
                    v-if="m.id === lastAiId && !streaming"
                    class="msg-act"
                    type="button"
                    title="基于同一个问题重新生成"
                    @click="regenerate"
                  >
                    <AppIcon name="refresh" :size="13" />重新生成
                  </button>
                </div>
              </div>
            </div>

            <div
              v-if="m.role === 'assistant' && m.id === lastAiId && followUps.length && !streaming"
              class="follow-ups"
            >
              <span class="follow-label"><AppIcon name="sparkles" :size="12" />接着问</span>
              <button
                v-for="q in followUps"
                :key="q"
                class="follow-chip"
                type="button"
                :disabled="streaming"
                @click="send(q)"
              >{{ q }}</button>
            </div>
          </template>
        </div>
      </div>

      <button
        v-if="showScrollBtn"
        class="scroll-btn"
        type="button"
        title="回到底部"
        aria-label="回到底部"
        @click="scrollBottom(true)"
      >
        <AppIcon name="down" :size="16" />
      </button>

      <div class="composer">
        <div class="composer-inner">
          <div class="composer-box">
            <textarea
              ref="composerEl"
              v-model="draft"
              rows="1"
              :maxlength="MAX_QUESTION_CHARS"
              :placeholder="streaming ? '正在生成回答，可点右侧停止…' : '问一个具体问题，答案会指回材料原文'"
              aria-label="输入你的问题"
              @keydown.enter="onEnter"
              @input="autoGrow"
            ></textarea>
            <div class="composer-actions">
              <span v-if="showCharCount" class="char-count">{{ draft.length }}/{{ MAX_QUESTION_CHARS }}</span>
              <button
                v-if="streaming"
                class="send-btn is-stop"
                type="button"
                title="停止生成"
                aria-label="停止生成"
                @click="stopGeneration"
              >
                <span class="stop-square"></span>
              </button>
              <button
                v-else
                class="send-btn"
                type="button"
                title="发送"
                aria-label="发送"
                :disabled="!draft.trim()"
                @click="send(draft)"
              >
                <AppIcon name="arrow-up" :size="17" />
              </button>
            </div>
          </div>
          <p class="composer-tip">
            <kbd>Enter</kbd> 发送 · <kbd>Shift</kbd> + <kbd>Enter</kbd> 换行 · 回答只依据《{{ doc.name }}》原文
          </p>
        </div>
      </div>
    </section>
  </div>
</template>
