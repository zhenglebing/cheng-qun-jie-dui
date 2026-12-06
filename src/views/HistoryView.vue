<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'
import { showToast } from '@/utils/toast'

const router = useRouter()
const store = useSessionStore()
const keyword = ref('')

const list = computed(() => {
  const k = keyword.value.trim().toLowerCase()
  return store.conversations.filter((c) => {
    if (!k) return true
    return (c.title + c.docName).toLowerCase().includes(k)
  })
})

function open(conv) {
  router.push({ path: `/chat/${conv.docId}`, query: { c: conv.id } })
}

function remove(conv) {
  store.removeConversation(conv.id)
  showToast('已删除该会话')
}

function lastText(conv) {
  const last = [...conv.messages].reverse().find((m) => m.text)
  return (last?.text || '').replace(/[#>*`]/g, '').slice(0, 70) || '暂无内容'
}

const when = (ts) => new Date(ts).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
// 一轮问答 = user + assistant，统一按轮次展示，和侧栏口径一致
const roundCount = (conv) => Math.max(1, Math.ceil(conv.messages.length / 2))
</script>

<template>
  <main class="page page-narrow">
    <div class="card-head" style="margin-bottom: 16px">
      <div>
        <h1 style="font-size: 20px; font-weight: 600">历史记录</h1>
        <p class="small muted" style="margin-top: 3px">会话保存在本机浏览器，换设备不同步</p>
      </div>
      <div style="position: relative">
        <span style="position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--ink-3)">
          <AppIcon name="search" :size="15" />
        </span>
        <input v-model="keyword" class="input" style="padding-left: 32px; width: 220px" placeholder="搜索标题或材料名" />
      </div>
    </div>

    <div v-if="!list.length" class="card">
      <div class="empty">
        <AppIcon name="history" :size="26" />
        <p class="empty-title">{{ keyword ? '没有匹配的会话' : '还没有历史记录' }}</p>
        <p class="tiny">{{ keyword ? '换个关键词试试' : '去工作台上传材料，问一次就有了' }}</p>
        <RouterLink v-if="!keyword" class="btn btn-primary btn-sm" to="/workbench" style="margin-top: 8px">去上传</RouterLink>
      </div>
    </div>

    <div v-else style="display: flex; flex-direction: column; gap: 10px">
      <article
        v-for="c in list"
        :key="c.id"
        class="card card-pad-sm hist-row"
      >
        <button class="hist-open" type="button" @click="open(c)">
          <div class="hist-main">
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px">
              <span class="badge badge-neutral">{{ c.docName }}</span>
              <span class="tiny dim" :title="`共 ${c.messages.length} 条消息`">{{ roundCount(c) }} 轮</span>
            </div>
            <h3 style="font-size: 13.5px; font-weight: 600">{{ c.title }}</h3>
            <p class="tiny dim" style="margin-top: 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
              {{ lastText(c) }}
            </p>
          </div>
        </button>
        <div style="display: flex; align-items: center; gap: 8px; flex-shrink: 0">
          <span class="tiny dim">{{ when(c.updatedAt) }}</span>
          <button class="btn btn-ghost btn-sm" type="button" aria-label="删除会话" @click="remove(c)">
            <AppIcon name="trash" :size="15" />
          </button>
        </div>
      </article>
    </div>
  </main>
</template>

<style scoped>
.hist-row {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  transition: border-color .15s, box-shadow .15s;
}
.hist-row:hover { border-color: #C9D6DA; box-shadow: var(--shadow); }
.hist-open { min-width: 0; flex: 1; text-align: left; border-radius: 6px; }
.hist-main { min-width: 0; }
@media (max-width: 640px) {
  .hist-row { align-items: flex-start; }
}
</style>
