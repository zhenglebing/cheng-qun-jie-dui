import { defineStore } from 'pinia'

const STORAGE_KEY = 'ra:state'
const SCHEMA_VERSION = 2
const MAX_DOCS = 20
const MAX_CONVERSATIONS = 50

const now = () => Date.now()
const uid = () => Math.random().toString(36).slice(2, 10) + now().toString(36).slice(-4)

const defaultTemplates = [
  { id: 'tpl-kp', name: '提炼考点', command: '考点提炼', desc: '从材料中抽取核心考点与定义', enabled: true },
  { id: 'tpl-ex', name: '生成习题', command: '习题生成', desc: '按考点生成练习与解析', enabled: true },
  { id: 'tpl-qa', name: '知识点答疑', command: '知识点问答', desc: '针对具体问题给出解释与出处', enabled: true },
  { id: 'tpl-sum', name: '章节小结', command: '章节小结', desc: '输出结构化小结与复习顺序建议', enabled: false },
]

function initialState() {
  return {
    version: SCHEMA_VERSION,
    docs: [],
    conversations: [],
    activeDocId: null,
    admin: { loggedIn: false, user: '' },
    agentConfig: {
      persona: '你是一名严谨的大学课程助教，只依据用户上传的课程材料作答。',
      rules: '1. 材料未涉及的内容必须明确说明「材料中未涉及」，不得编造。\n2. 回答先给结论，再给依据，必要时标注材料中的原句。\n3. 使用简体中文，术语首次出现给出定义。',
      model: 'mock-review-1',
      temperature: 0.3,
      maxTokens: 2048,
      enabled: true,
    },
    templates: defaultTemplates.map((t) => ({ ...t })),
    callLogs: [],
  }
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return initialState()
    const data = JSON.parse(raw)
    if (data.version !== SCHEMA_VERSION) return initialState()
    return { ...initialState(), ...data }
  } catch {
    return initialState()
  }
}

export const useSessionStore = defineStore('session', {
  state: () => load(),

  getters: {
    activeDoc: (s) => s.docs.find((d) => d.id === s.activeDocId) || null,
    conversationsOf: (s) => (docId) => s.conversations.filter((c) => c.docId === docId),
    todayCalls: (s) => {
      const start = new Date().setHours(0, 0, 0, 0)
      return s.callLogs.filter((l) => l.at >= start)
    },
    totalTokens: (s) => s.callLogs.reduce((sum, l) => sum + (l.tokens || 0), 0),
  },

  actions: {
    persist() {
      try {
        const snapshot = {
          version: this.version,
          docs: this.docs.slice(0, MAX_DOCS),
          conversations: this.conversations.slice(0, MAX_CONVERSATIONS),
          activeDocId: this.activeDocId,
          admin: this.admin,
          agentConfig: this.agentConfig,
          templates: this.templates,
          callLogs: this.callLogs.slice(-200),
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
      } catch {
        // 配额溢出：优先丢弃最旧的文档正文，保证会话仍可保存
        this.docs = this.docs.slice(0, 5).map((d, i) => (i === 0 ? d : { ...d, text: '' }))
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(this.$state))
        } catch { /* 存储不可用时仅保留内存态 */ }
      }
    },

    addDoc({ name, size, ext, text }) {
      const doc = {
        id: uid(), name, size, ext, text: text || '',
        chars: (text || '').length, createdAt: now(),
      }
      this.docs.unshift(doc)
      this.docs = this.docs.slice(0, MAX_DOCS)
      this.activeDocId = doc.id
      this.persist()
      return doc
    },

    removeDoc(id) {
      this.docs = this.docs.filter((d) => d.id !== id)
      this.conversations = this.conversations.filter((c) => c.docId !== id)
      if (this.activeDocId === id) this.activeDocId = this.docs[0]?.id || null
      this.persist()
    },

    setActiveDoc(id) {
      this.activeDocId = id
      this.persist()
    },

    createConversation(docId, title) {
      const conv = {
        id: uid(), docId,
        docName: this.docs.find((d) => d.id === docId)?.name || '未命名材料',
        title: title || '新会话',
        messages: [], createdAt: now(), updatedAt: now(),
      }
      this.conversations.unshift(conv)
      this.conversations = this.conversations.slice(0, MAX_CONVERSATIONS)
      this.persist()
      return conv
    },

    appendMessage(convId, message) {
      const conv = this.conversations.find((c) => c.id === convId)
      if (!conv) return
      conv.messages.push({ id: uid(), at: now(), ...message })
      conv.updatedAt = now()
      if (conv.messages.length === 1 && message.role === 'user') {
        conv.title = message.text.slice(0, 20) || conv.title
      }
      this.persist()
    },

    updateLastMessage(convId, text) {
      const conv = this.conversations.find((c) => c.id === convId)
      if (!conv || !conv.messages.length) return
      const last = conv.messages[conv.messages.length - 1]
      if (last.role === 'assistant') last.text = text
      conv.updatedAt = now()
      this.persist()
    },

    removeConversation(id) {
      this.conversations = this.conversations.filter((c) => c.id !== id)
      this.persist()
    },

    logCall(entry) {
      this.callLogs.unshift({ id: uid(), at: now(), ...entry })
      this.callLogs = this.callLogs.slice(0, 200)
      this.persist()
    },

    login(user, password) {
      // 演示后台：账号固定，仅用于原型演示，不具备真实鉴权能力（已在设计说明书 8.7 节声明）
      if (user === 'admin' && password === 'admin123') {
        this.admin = { loggedIn: true, user }
        this.persist()
        return true
      }
      return false
    },

    logout() {
      this.admin = { loggedIn: false, user: '' }
      this.persist()
    },

    saveAgentConfig(patch) {
      this.agentConfig = { ...this.agentConfig, ...patch }
      this.persist()
    },

    saveTemplate(tpl) {
      const idx = this.templates.findIndex((t) => t.id === tpl.id)
      if (idx >= 0) this.templates[idx] = { ...this.templates[idx], ...tpl }
      else this.templates.push({ ...tpl, id: uid() })
      this.persist()
    },

    removeTemplate(id) {
      this.templates = this.templates.filter((t) => t.id !== id)
      this.persist()
    },

    resetAll() {
      Object.assign(this.$state, initialState())
      this.persist()
    },
  },
})
