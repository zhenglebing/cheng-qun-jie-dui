<script setup>
import { useRouter, useRoute } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import AppLogo from '@/components/AppLogo.vue'
import { useSessionStore } from '@/stores/session'
import { showToast } from '@/utils/toast'

const router = useRouter()
const route = useRoute()
const store = useSessionStore()

const links = [
  { to: '/admin/agent', label: '智能体配置', icon: 'settings' },
  { to: '/admin/templates', label: '指令模板', icon: 'list' },
  { to: '/admin/records', label: '会话记录', icon: 'users' },
  { to: '/admin/monitor', label: '额度监控', icon: 'activity' },
]

function logout() {
  store.logout()
  showToast('已退出后台')
  router.push('/')
}
</script>

<template>
  <div class="admin-shell">
    <aside class="admin-side">
      <div class="admin-brand">
        <AppLogo class="admin-logo" :size="28" />
        <span style="font-size: 13px; font-weight: 500">Review-AI 后台</span>
      </div>
      <p class="admin-side-title">管理</p>
      <RouterLink
        v-for="l in links"
        :key="l.to"
        :to="l.to"
        class="admin-link"
        :class="{ active: route.path === l.to }"
      >
        <AppIcon :name="l.icon" :size="16" />
        {{ l.label }}
      </RouterLink>
    </aside>

    <div class="admin-main">
      <div class="admin-topbar">
        <span class="tiny dim">当前账号：{{ store.admin.user }}</span>
        <div style="display: flex; gap: 8px">
          <RouterLink class="btn btn-secondary btn-sm" to="/">
            <AppIcon name="back" :size="14" />
            返回前台
          </RouterLink>
          <button class="btn btn-ghost btn-sm" @click="logout">
            <AppIcon name="logout" :size="14" />
            退出
          </button>
        </div>
      </div>
      <RouterView />
    </div>
  </div>
</template>

<style scoped>
.admin-brand {
  display: flex; align-items: center; gap: 9px;
  padding: 4px 10px 18px; margin-bottom: 6px;
  border-bottom: 1px solid rgba(255, 255, 255, .1);
}
.admin-logo { border-radius: 8px; box-shadow: 0 2px 8px rgba(0, 0, 0, .22); }
.admin-topbar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-bottom: 20px; padding-bottom: 12px; border-bottom: 1px solid var(--line);
}
</style>
