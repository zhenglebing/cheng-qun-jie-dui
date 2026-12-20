import { describe, it, expect, vi, beforeEach } from 'vitest'

// 捕获 router.beforeEach 注册的守卫；用假的 store 替代真实 Pinia 实例
const h = vi.hoisted(() => ({
  guard: null,
  store: { admin: { loggedIn: false } },
}))

vi.mock('vue-router', () => ({
  createWebHashHistory: vi.fn(() => ({ kind: 'hash' })),
  createRouter: vi.fn(({ routes }) => ({
    routes,
    beforeEach: (fn) => { h.guard = fn },
  })),
}))

vi.mock('@/stores/session', () => ({
  useSessionStore: () => h.store,
}))

import router from '../../src/router/index'

const fakeRoute = (fullPath, meta = {}) => ({ fullPath, matched: [{ meta }] })

describe('路由守卫', () => {
  beforeEach(() => {
    h.store.admin.loggedIn = false
  })

  it('未登录访问后台受保护页会重定向到登录页并携带 redirect', () => {
    expect(h.guard).toBeTypeOf('function')
    expect(h.guard(fakeRoute('/admin/agent', { auth: true }))).toEqual({
      name: 'admin-login',
      query: { redirect: '/admin/agent' },
    })
  })

  it('已登录访问后台受保护页放行', () => {
    h.store.admin.loggedIn = true
    expect(h.guard(fakeRoute('/admin/monitor', { auth: true }))).toBe(true)
    expect(h.guard(fakeRoute('/admin/records', { auth: true }))).toBe(true)
  })

  it('普通页面不受登录状态影响', () => {
    expect(h.guard(fakeRoute('/workbench', { nav: 'workbench' }))).toBe(true)
    expect(h.guard(fakeRoute('/admin/login', { admin: true }))).toBe(true)
    h.store.admin.loggedIn = true
    expect(h.guard(fakeRoute('/'))).toBe(true)
  })
})

describe('路由表结构', () => {
  it('包含主要页面与后台鉴权元信息', () => {
    const paths = router.routes.map((r) => r.path)
    expect(paths).toEqual(expect.arrayContaining([
      '/', '/workbench', '/chat/:docId?', '/history', '/admin/login', '/admin', '/:pathMatch(.*)*',
    ]))

    const admin = router.routes.find((r) => r.path === '/admin')
    expect(admin.meta).toMatchObject({ admin: true, auth: true })
    expect(admin.children.map((c) => c.path)).toEqual(
      expect.arrayContaining(['', 'agent', 'templates', 'records', 'monitor']),
    )
    expect(router.routes.find((r) => r.path === '/admin/login').meta.admin).toBe(true)
  })
})
