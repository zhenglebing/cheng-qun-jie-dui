import { createRouter, createWebHashHistory } from 'vue-router'
import { useSessionStore } from '@/stores/session'

const routes = [
  { path: '/', name: 'home', component: () => import('@/views/HomeView.vue'), meta: { nav: 'home' } },
  { path: '/workbench', name: 'workbench', component: () => import('@/views/WorkbenchView.vue'), meta: { nav: 'workbench' } },
  { path: '/chat/:docId?', name: 'chat', component: () => import('@/views/ChatView.vue'), meta: { nav: 'workbench' } },
  { path: '/history', name: 'history', component: () => import('@/views/HistoryView.vue'), meta: { nav: 'history' } },

  { path: '/admin/login', name: 'admin-login', component: () => import('@/views/admin/LoginView.vue'), meta: { admin: true } },
  {
    path: '/admin',
    component: () => import('@/views/admin/AdminLayout.vue'),
    meta: { admin: true, auth: true },
    children: [
      { path: '', redirect: '/admin/agent' },
      { path: 'agent', name: 'admin-agent', component: () => import('@/views/admin/AgentConfigView.vue') },
      { path: 'templates', name: 'admin-templates', component: () => import('@/views/admin/TemplatesView.vue') },
      { path: 'records', name: 'admin-records', component: () => import('@/views/admin/RecordsView.vue') },
      { path: 'monitor', name: 'admin-monitor', component: () => import('@/views/admin/MonitorView.vue') },
    ],
  },

  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue') },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

router.beforeEach((to) => {
  if (to.matched.some((r) => r.meta.auth)) {
    const store = useSessionStore()
    if (!store.admin.loggedIn) {
      return { name: 'admin-login', query: { redirect: to.fullPath } }
    }
  }
  return true
})

export default router
