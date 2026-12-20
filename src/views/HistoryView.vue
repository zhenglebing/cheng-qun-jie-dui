<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'
import { showToast } from '@/utils/toast'
import { confirmDialog } from '@/utils/dialog'
import { formatDateTime, roundLabel, snippetOf, roundCount } from '@/utils/format'

const router = useRouter()
const store = useSessionStore()
const keyword = ref('')

// 空白草稿（还没提问的新会话）不进入历史记录，避免列表里出现没有内容的条目
const all = computed(() => store.conversations.filter((c) => c.messages.length > 0))

const list = computed(() => {
  const k = keyword.value.trim().toLowerCase()
  return all.value
    .filter((c) => {
      if (!k) return true
      if ((c.title + c.docName).toLowerCase().includes(k)) return true
      return c.messages.some((m) => (m.text || '').toLowerCase().includes(k))
    })
    .slice()
    .sort((a, b) => b.updatedAt - a.updatedAt)
})

function open(conv) {
  router.push({ name: 'chat', params: { docId: conv.docId }, query: { c: conv.id } })
}

async function remove(conv) {
  const rounds = roundCount(conv)
  const ok = await confirmDialog({
    title: rounds > 0 ? '删除这段对话？' : '删除空对话？',
    message: rounds > 0
      ? `「${conv.title}」里的 ${rounds} 轮问答会一并删除，且无法恢复。`
      : `将移除空对话「${conv.title}」。`,
    confirmText: '删除',
    danger: true,
  })
  if (!ok) return
  store.removeConversation(conv.id)
  showToast('已删除该对话')
}
</script>

<template>
  <main class="page page-narrow">
    <div class="card-head" style="margin-bottom: 16px; flex-wrap: wrap">
      <div>
        <h1 style="font-size: 21px; font-weight: 650; letter-spacing: -.2px">历史记录</h1>
        <p class="small muted" style="margin-top: 3px">所有对话保存在本机浏览器，换设备不同步 · 共 {{ all.length }} 段</p>
      </div>
      <div style="position: relative">
        <span style="position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: var(--ink-3); pointer-events: none">
          <AppIcon name="search" :size="15" />
        </span>
        <input
          v-model="keyword"
          class="input"
          type="search"
          style="padding-left: 33px; width: 240px; max-width: 100%"
          placeholder="搜索标题、材料或对话内容"
          aria-label="搜索历史对话"
        />
      </div>
    </div>

    <div v-if="!list.length" class="card">
      <div class="empty">
        <AppIcon name="history" :size="26" />
        <p class="empty-title">{{ keyword ? '没有匹配的对话' : '还没有历史记录' }}</p>
        <p class="tiny">{{ keyword ? '换个关键词试试，或清空搜索框' : '去工作台上传材料，问一次就有了' }}</p>
        <RouterLink v-if="!keyword" class="btn btn-primary btn-sm" to="/workbench" style="margin-top: 8px">去上传</RouterLink>
      </div>
    </div>

    <div v-else class="hist-list">
      <article v-for="c in list" :key="c.id" class="card card-pad-sm hist-row">
        <button class="hist-open" type="button" @click="open(c)">
          <span class="hist-icon"><AppIcon name="message" :size="16" /></span>
          <span class="hist-main">
            <span class="hist-top">
              <span class="hist-title">{{ c.title }}</span>
              <span class="badge badge-neutral hist-doc">{{ c.docName }}</span>
              <span class="tiny dim hist-round">{{ roundLabel(c) }}</span>
            </span>
            <span class="hist-snippet">{{ snippetOf(c) }}</span>
          </span>
        </button>
        <div class="hist-side">
          <span class="tiny dim hist-time">{{ formatDateTime(c.updatedAt) }}</span>
          <button class="icon-btn" type="button" title="删除对话" aria-label="删除对话" @click="remove(c)">
            <AppIcon name="trash" :size="15" />
          </button>
        </div>
      </article>
    </div>
  </main>
</template>

<style scoped>
.hist-list { display: flex; flex-direction: column; gap: 10px; }
.hist-row {
  display: flex; align-items: center; justify-content: space-between; gap: 14px;
  transition: border-color .15s, box-shadow .15s;
}
.hist-row:hover { border-color: #C4D4D9; box-shadow: var(--shadow-md); }
.hist-open { flex: 1; min-width: 0; display: flex; align-items: flex-start; gap: 12px; text-align: left; border-radius: 8px; }
.hist-icon {
  width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;
  display: grid; place-items: center; background: var(--primary-soft); color: var(--primary);
}
.hist-main { flex: 1; min-width: 0; display: block; }
.hist-top { display: flex; align-items: center; gap: 8px; margin-bottom: 3px; min-width: 0; }
.hist-title { font-size: 13.5px; font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hist-doc { flex-shrink: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; display: inline-block; max-width: 180px; }
.hist-round { flex-shrink: 0; }
.hist-snippet {
  display: block; font-size: 12.5px; color: var(--ink-3);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.hist-side { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.hist-time { white-space: nowrap; }
@media (max-width: 640px) {
  .hist-row { align-items: flex-start; }
  .hist-icon { display: none; }
  .hist-side { flex-direction: column-reverse; align-items: flex-end; gap: 4px; }
  .hist-doc { max-width: 110px; }
}
</style>
