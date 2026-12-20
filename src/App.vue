<script setup>
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import AppLogo from '@/components/AppLogo.vue'
import AppToast from '@/components/AppToast.vue'
import AppDialog from '@/components/AppDialog.vue'
import { useSessionStore } from '@/stores/session'
import { showToast } from '@/utils/toast'

const route = useRoute()
const router = useRouter()
const store = useSessionStore()

watch(() => store.storageWarning, (limited) => {
  if (limited) showToast('浏览器存储空间不足：已优先保留当前材料和近期会话', 'info', 5000)
})

const nav = [
  { key: 'home', label: '首页', to: '/', icon: 'home' },
  { key: 'workbench', label: '工作台', to: '/workbench', icon: 'file-text' },
  { key: 'history', label: '历史记录', to: '/history', icon: 'history' },
]

const isAdmin = computed(() => route.path.startsWith('/admin'))
const activeKey = computed(() => route.meta.nav || '')

function onBrand() {
  if (route.path !== '/') router.push('/')
}

// 「开始复习」不能写成固定指向 /workbench 的链接：
// 用户在 workbench 页点它会触发同路径跳转，router 视为重复导航，表现为点了没反应。
// 已经在某个会话里时，相当于「新开一段对话」，但不会重复堆出空的「新会话」。
function onStart() {
  const target = store.activeDocId || store.docs[0]?.id
  if (!target) {
    if (route.path !== '/workbench') router.push('/workbench')
    showToast('先上传一份材料，或直接粘贴文本', 'info')
    return
  }
  const currentDocId = String(route.params.docId || store.activeDocId || '')
  if (route.name === 'chat' && currentDocId === target) {
    const currentId = typeof route.query.c === 'string' ? route.query.c : ''
    const current = store.conversations.find((c) => c.id === currentId)
    if (current && current.messages.length === 0) return
    const draft = store.createConversation(target, '新会话', { reuseEmpty: true })
    if (draft.id === currentId) return
    router.push({ name: 'chat', params: { docId: target }, query: { c: draft.id } })
    return
  }
  router.push({ name: 'chat', params: { docId: target } })
}
</script>

<template>
  <div v-if="!isAdmin" class="app-shell">
    <header class="topnav">
      <div class="topnav-inner">
        <a class="brand" href="#/" aria-label="Review-AI 首页" @click.prevent="onBrand">
          <AppLogo class="brand-logo" :size="32" />
          <span>
            <span class="brand-name">Review-AI</span>
            <span class="brand-sub">大学生课程复习助手</span>
          </span>
        </a>

        <div class="nav-right">
          <nav class="nav-links" aria-label="主导航">
            <RouterLink
              v-for="item in nav"
              :key="item.key"
              :to="item.to"
              :class="{ active: activeKey === item.key }"
            >
              <AppIcon :name="item.icon" :size="15" />
              {{ item.label }}
            </RouterLink>
          </nav>
          <button class="btn btn-primary btn-sm" type="button" @click="onStart">
            <AppIcon name="sparkles" :size="15" />
            开始复习
          </button>
          <RouterLink class="btn btn-secondary btn-sm admin-entry" to="/admin">
            <AppIcon name="shield" :size="14" />
            后台
          </RouterLink>
        </div>
      </div>
    </header>

    <RouterView />
  </div>

  <RouterView v-else />

  <AppToast />
  <AppDialog />
</template>
