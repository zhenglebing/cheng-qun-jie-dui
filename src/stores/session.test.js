import { describe, it, expect, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useSessionStore, MAX_DOCUMENT_CHARACTERS } from './session'

function makeStorage({ failFirst = false } = {}) {
  const map = new Map()
  let calls = 0
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      calls++
      if (failFirst && calls === 1) throw new Error('QuotaExceededError')
      map.set(k, String(v))
    },
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  }
}

function freshStore() {
  setActivePinia(createPinia())
  return useSessionStore()
}

const DOC_TEXT = '软件配置管理是贯穿软件生命周期的活动。配置管理的主要内容包括版本控制、变更控制和配置审计。版本控制用于记录文件的历史变更，支持多人协作开发。'

beforeEach(() => {
  globalThis.localStorage = makeStorage()
})

describe('session store', () => {
  it('添加材料后自动选中并持久化，超长文本被拒绝', () => {
    const store = freshStore()
    const doc = store.addDoc({ name: 'crm.txt', size: 10, ext: 'txt', text: DOC_TEXT })
    expect(store.docs).toHaveLength(1)
    expect(store.activeDocId).toBe(doc.id)
    expect(doc.chars).toBe(DOC_TEXT.length)
    expect(() => store.addDoc({ name: 'huge.txt', size: 1, ext: 'txt', text: 'x'.repeat(MAX_DOCUMENT_CHARACTERS + 1) })).toThrow(/最多支持/)
  })

  it('首条用户消息生成标题（压缩空白并截断），后续消息不再改标题', () => {
    const store = freshStore()
    const doc = store.addDoc({ name: 'crm.txt', size: 10, ext: 'txt', text: DOC_TEXT })
    const conv = store.createConversation(doc.id, '新会话')
    store.appendMessage(conv.id, { role: 'user', text: '  材料里关于\n版本控制的关键点有哪些？还有很多很多字要截断掉才行  ' })
    expect(conv.title.length).toBeLessThanOrEqual(24)
    expect(conv.title.startsWith('材料里关于 版本控制')).toBe(true)
    const firstTitle = conv.title
    store.appendMessage(conv.id, { role: 'assistant', text: '回答' })
    store.appendMessage(conv.id, { role: 'user', text: '第二个问题' })
    expect(conv.title).toBe(firstTitle)
  })

  it('createConversation 支持复用空会话，避免堆出一串新会话', () => {
    const store = freshStore()
    const doc = store.addDoc({ name: 'crm.txt', size: 10, ext: 'txt', text: DOC_TEXT })
    const a = store.createConversation(doc.id, '新会话')
    const b = store.createConversation(doc.id, '新会话', { reuseEmpty: true })
    expect(b.id).toBe(a.id)
    expect(store.conversations).toHaveLength(1)
    store.appendMessage(a.id, { role: 'user', text: '问题' })
    const c = store.createConversation(doc.id, '新会话', { reuseEmpty: true })
    expect(c.id).not.toBe(a.id)
    expect(store.conversations).toHaveLength(2)
  })

  it('重命名会去掉首尾空白并拒绝空标题', () => {
    const store = freshStore()
    const doc = store.addDoc({ name: 'crm.txt', size: 10, ext: 'txt', text: DOC_TEXT })
    const conv = store.createConversation(doc.id, '新会话')
    expect(store.renameConversation(conv.id, '  版本控制复习  ')).toBe(true)
    expect(conv.title).toBe('版本控制复习')
    expect(store.renameConversation(conv.id, '   ')).toBe(false)
    expect(conv.title).toBe('版本控制复习')
    expect(store.renameConversation('missing', '标题')).toBe(false)
  })

  it('dropLastAssistant 只删除末尾的助手消息', () => {
    const store = freshStore()
    const doc = store.addDoc({ name: 'crm.txt', size: 10, ext: 'txt', text: DOC_TEXT })
    const conv = store.createConversation(doc.id, '新会话')
    store.appendMessage(conv.id, { role: 'user', text: '问题' })
    expect(store.dropLastAssistant(conv.id)).toBe(false)
    store.appendMessage(conv.id, { role: 'assistant', text: '回答' })
    expect(store.dropLastAssistant(conv.id)).toBe(true)
    expect(conv.messages).toHaveLength(1)
    expect(conv.messages[0].role).toBe('user')
  })

  it('删除材料会级联清理它的对话并更新当前材料', () => {
    const store = freshStore()
    const doc1 = store.addDoc({ name: 'a.txt', size: 10, ext: 'txt', text: DOC_TEXT })
    const doc2 = store.addDoc({ name: 'b.txt', size: 10, ext: 'txt', text: DOC_TEXT })
    store.createConversation(doc2.id, '对话')
    expect(store.activeDocId).toBe(doc2.id)
    store.removeDoc(doc2.id)
    expect(store.docs.map((d) => d.id)).toEqual([doc1.id])
    expect(store.conversations).toHaveLength(0)
    expect(store.activeDocId).toBe(doc1.id)
  })

  it('setActiveDoc 忽略不存在的材料', () => {
    const store = freshStore()
    const doc = store.addDoc({ name: 'a.txt', size: 10, ext: 'txt', text: DOC_TEXT })
    store.setActiveDoc('not-exist')
    expect(store.activeDocId).toBe(doc.id)
  })

  it('加载损坏缓存时逐字段兜底，不拖垮应用', () => {
    localStorage.map.set('ra:state', JSON.stringify({
      version: 2,
      docs: [
        { id: 'd1', name: 'a.txt', text: DOC_TEXT, size: 'bad', createdAt: 'x' },
        { id: 123, name: 'bad' },
        null,
      ],
      conversations: [
        { id: 'c1', docId: 'd1', title: '   ', messages: [{ role: 'assistant', text: '', streaming: true }, { role: 'system', text: 'x' }] },
        { id: 'c2', docId: 'missing', messages: [] },
      ],
      activeDocId: 'ghost',
      agentConfig: 'not-an-object',
      templates: [{ id: 't1', name: '  ', command: 'x' }, { name: '可用', command: '指令' }, 'junk'],
      callLogs: [{ at: 'bad' }, { at: 100, status: 'weird', mode: 'x', tokens: '12' }, null],
    }))
    const store = freshStore()
    expect(store.docs).toHaveLength(1)
    expect(store.docs[0].chars).toBe(DOC_TEXT.length)
    expect(Number.isFinite(store.docs[0].createdAt)).toBe(true)
    expect(store.activeDocId).toBe('d1')
    expect(store.conversations).toHaveLength(1)
    expect(store.conversations[0].title).toBe('新会话')
    expect(store.conversations[0].messages).toHaveLength(1)
    expect(store.conversations[0].messages[0].text).toContain('上次生成未完成')
    expect(store.agentConfig.temperature).toBe(0.3)
    expect(store.agentConfig.persona).toContain('助教')
    expect(store.templates).toHaveLength(1)
    expect(store.templates[0].name).toBe('可用')
    expect(store.callLogs).toHaveLength(1)
    expect(store.callLogs[0].status).toBe('success')
    expect(store.callLogs[0].mode).toBe('mock')
  })

  it('saveAgentConfig 会夹取参数范围并忽略非法字段', () => {
    const store = freshStore()
    store.saveAgentConfig({ temperature: 9, maxTokens: '99999', persona: '  新助教  ', enabled: false, unknown: 'x' })
    expect(store.agentConfig.temperature).toBe(1)
    expect(store.agentConfig.maxTokens).toBe(8192)
    expect(store.agentConfig.persona).toBe('新助教')
    expect(store.agentConfig.enabled).toBe(false)
    expect('unknown' in store.agentConfig).toBe(false)
  })

  it('模板保存、切换与删除保持字段完整', () => {
    const store = freshStore()
    const tpl = store.templates[0]
    store.saveTemplate({ id: tpl.id, enabled: false })
    expect(store.templates.find((t) => t.id === tpl.id)).toMatchObject({ name: tpl.name, command: tpl.command, enabled: false })
    store.saveTemplate({ name: '新模板', command: '新指令', desc: '说明', enabled: true })
    const added = store.templates.find((t) => t.command === '新指令')
    expect(added.id).toBeTruthy()
    store.removeTemplate(added.id)
    expect(store.templates.find((t) => t.command === '新指令')).toBeUndefined()
  })

  it('存储配额不足时逐级精简副本并标记 storageWarning', () => {
    globalThis.localStorage = makeStorage({ failFirst: true })
    const store = freshStore()
    const doc = store.addDoc({ name: 'a.txt', size: 10, ext: 'txt', text: DOC_TEXT })
    // addDoc 的第一次持久化会失败一次，随后降级为只保留当前材料的精简副本
    expect(store.storageWarning).toBe(true)
    const compact = JSON.parse(localStorage.map.get('ra:state'))
    expect(compact.docs).toHaveLength(1)
    expect(compact.callLogs).toEqual([])
    expect(store.docs).toHaveLength(1)

    // 下一次写入恢复正常后，清掉告警标记并写入完整副本
    const conv = store.createConversation(doc.id, '对话')
    expect(store.storageWarning).toBe(false)
    const saved = JSON.parse(localStorage.map.get('ra:state'))
    expect(saved.conversations).toHaveLength(1)
    expect(saved.conversations[0].id).toBe(conv.id)
    expect(conv.docId).toBe(doc.id)
  })

  it('演示登录态不会写入持久化存储', () => {
    const store = freshStore()
    expect(store.login('admin', 'wrong')).toBe(false)
    expect(store.login('admin', 'admin123')).toBe(true)
    expect(store.admin.loggedIn).toBe(true)
    const saved = JSON.parse(localStorage.map.get('ra:state'))
    expect(saved.admin).toEqual({ loggedIn: false, user: '' })
  })
})
