<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import AppToast from '@/components/AppToast.vue'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const router = useRouter()
const store = useSessionStore()

const nav = [
  { key: 'home', label: '首页', to: '/' },
  { key: 'workbench', label: '工作台', to: '/workbench' },
  { key: 'history', label: '历史记录', to: '/history' },
]

const isAdmin = computed(() => route.path.startsWith('/admin'))
const activeKey = computed(() => route.meta.nav || '')

function onBrand() {
  router.push('/')
}
</script>

<template>
  <div v-if="!isAdmin" class="app-shell">
    <header class="topnav">
      <div class="topnav-inner">
        <a class="brand" href="#/" @click.prevent="onBrand">
          <span class="brand-mark">R</span>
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
              {{ item.label }}
            </RouterLink>
          </nav>
          <RouterLink class="btn btn-primary btn-sm" to="/workbench">
            <AppIcon name="sparkles" :size="15" />
            开始复习
          </RouterLink>
          <RouterLink class="btn btn-secondary btn-sm" to="/admin">
            后台
          </RouterLink>
        </div>
      </div>
    </header>

    <RouterView />
  </div>

  <RouterView v-else />

  <AppToast />
</template>
