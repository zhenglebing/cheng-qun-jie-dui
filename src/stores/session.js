import { defineStore } from 'pinia'

const STORAGE_KEY = 'ra:state'
const SCHEMA_VERSION = 2
const MAX_DOCS = 20
const MAX_CONVERSATIONS = 50
const MAX_MESSAGES_PER_CONVERSATION = 100
const MAX_TITLE_CHARS = 40
export const MAX_DOCUMENT_CHARACTERS = 400_000

const now = () => Date.now()
const uid = () => globalThis.crypto?.randomUUID?.() || `${now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
const cleanTitle = (value) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_CHARS)

const defaultTemplates = [
  { id: 'tpl-kp', name: '提炼考点', command: '考点提炼', desc: '从材料中抽取核心考点与定义', enabled: true },
  { id: 'tpl-ex', name: '生成习题', command: '习题生成', desc: '按考点生成练习与解析', enabled: true },
  { id: 'tpl-qa', name: '知识点答疑', command: '知识点问答', desc: '针对具体问题给出解释与出处', enabled: true },
  { id: 'tpl-sum', name: '章节小结', command: '章节小结', desc: '输出结构化小结与复习顺序建议', enabled: false },
]

function initialState() {
  return {
    version: SCHEMA_VERSION,
    storageWarning: false,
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

/** 缓存可能被手工改坏：逐字段校验并夹取范围，避免一个脏字段拖垮整个应用 */
function normalizeAgentConfig(raw, fallback) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...fallback }
  const cfg = { ...fallback }
  for (const key of ['persona', 'rules', 'model']) {
    if (typeof raw[key] === 'string' && raw[key].trim()) cfg[key] = raw[key].trim()
  }
  const temp = Number(raw.temperature)
  if (Number.isFinite(temp)) cfg.temperature = Math.min(1, Math.max(0, Math.round(temp * 10) / 10))
  const tokens = Number(raw.maxTokens)
  if (Number.isFinite(tokens)) cfg.maxTokens = Math.min(8192, Math.max(256, Math.round(tokens)))
  if (typeof raw.enabled === 'boolean') cfg.enabled = raw.enabled
  return cfg
}

function normalizeTemplates(raw, fallback) {
  if (!Array.isArray(raw)) return fallback
  const seen = new Set()
  const list = []
  for (const t of raw) {
    if (!t || typeof t !== 'object') continue
    if (typeof t.name !== 'string' || typeof t.command !== 'string') continue
    const name = t.name.trim().slice(0, 30)
    const command = t.command.trim().slice(0, 60)
    if (!name || !command) continue
    let id = typeof t.id === 'string' && t.id ? t.id : uid()
    if (seen.has(id)) id = uid()
    seen.add(id)
    list.push({
      id,
      name,
      command,
      desc: typeof t.desc === 'string' ? t.desc.trim().slice(0, 120) : '',
      enabled: t.enabled !== false,
    })
  }
  return list
}

function normalizeCallLogs(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((l) => l && typeof l === 'object' && Number.isFinite(Number(l.at)))
    .slice(0, 200)
    .map((l) => ({
      id: typeof l.id === 'string' && l.id ? l.id : uid(),
      at: Number(l.at),
      docId: typeof l.docId === 'string' ? l.docId : '',
      docName: typeof l.docName === 'string' ? l.docName : '',
      type: typeof l.type === 'string' ? l.type : '自由提问',
      chars: Number.isFinite(Number(l.chars)) ? Number(l.chars) : 0,
      tokens: Number.isFinite(Number(l.tokens)) ? Number(l.tokens) : 0,
      latency: Number.isFinite(Number(l.latency)) ? Number(l.latency) : 0,
      status: ['success', 'error', 'stopped'].includes(l.status) ? l.status : 'success',
      mode: ['mock', 'server', 'cache'].includes(l.mode) ? l.mode : 'mock',
      tokenSource: ['estimated', 'reported', 'cached'].includes(l.tokenSource) ? l.tokenSource : 'estimated',
    }))
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return initialState()
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object' || Array.isArray(data)) return initialState()

    // 兼容旧版本的数据结构。只接收符合预期形状的数据，避免损坏的缓存拖垮整个应用。
    const defaults = initialState()
    const docs = Array.isArray(data.docs)
      ? data.docs
        .filter((d) => d && typeof d.id === 'string' && typeof d.name === 'string' && typeof d.text === 'string')
        .slice(0, MAX_DOCS)
        .map((d) => ({
          id: d.id,
          name: d.name,
          ext: typeof d.ext === 'string' ? d.ext : 'txt',
          size: Number.isFinite(Number(d.size)) ? Number(d.size) : d.text.length,
          text: d.text,
          chars: d.text.length,
          createdAt: Number.isFinite(Number(d.createdAt)) ? Number(d.createdAt) : now(),
        }))
      : []
    const docIds = new Set(docs.map((d) => d.id))
    const conversations = Array.isArray(data.conversations)
      ? data.conversations
        .filter((c) => c && typeof c.id === 'string' && docIds.has(c.docId))
        .slice(0, MAX_CONVERSATIONS)
        .map((c) => {
          const createdAt = Number.isFinite(Number(c.createdAt)) ? Number(c.createdAt) : now()
          return {
            id: c.id,
            docId: c.docId,
            docName: typeof c.docName === 'string' ? c.docName : '',
            title: cleanTitle(c.title) || '新会话',
            createdAt,
            updatedAt: Number.isFinite(Number(c.updatedAt)) ? Number(c.updatedAt) : createdAt,
            messages: (Array.isArray(c.messages) ? c.messages : [])
              .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string')
              .slice(-MAX_MESSAGES_PER_CONVERSATION)
              .map((m) => ({
                id: typeof m.id === 'string' && m.id ? m.id : uid(),
                at: Number.isFinite(Number(m.at)) ? Number(m.at) : now(),
                role: m.role,
                text: m.streaming && !m.text ? '上次生成未完成，请重新提问继续复习。' : m.text,
                ...(typeof m.command === 'string' && m.command ? { command: m.command } : {}),
                streaming: false,
              })),
          }
        })
      : []

    return {
      version: SCHEMA_VERSION,
      storageWarning: false,
      docs,
      conversations,
      activeDocId: docIds.has(data.activeDocId) ? data.activeDocId : docs[0]?.id || null,
      // 演示登录状态不作为认证凭证持久化；刷新后要求重新登录。
      admin: { loggedIn: false, user: '' },
      agentConfig: normalizeAgentConfig(data.agentConfig, defaults.agentConfig),
      templates: normalizeTemplates(data.templates, defaults.templates),
      callLogs: normalizeCallLogs(data.callLogs),
    }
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
      const snapshot = {
        version: SCHEMA_VERSION,
        docs: this.docs.slice(0, MAX_DOCS),
        conversations: this.conversations.slice(0, MAX_CONVERSATIONS).map((c) => ({
          ...c,
          messages: c.messages.slice(-MAX_MESSAGES_PER_CONVERSATION),
        })),
        activeDocId: this.activeDocId,
        // 这是纯前端演示登录，不把登录态当作安全凭证保存。
        admin: { loggedIn: false, user: '' },
        agentConfig: this.agentConfig,
        templates: this.templates,
        callLogs: this.callLogs.slice(0, 200),
      }

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
        this.storageWarning = false
        return true
      } catch {
        // 配额紧张时逐级精简持久化副本，不修改页面当前正在使用的内存态。
        const activeDoc = snapshot.docs.find((d) => d.id === snapshot.activeDocId) || snapshot.docs[0]
        const compact = {
          ...snapshot,
          docs: activeDoc ? [activeDoc] : [],
          conversations: snapshot.conversations
            .filter((c) => c.docId === activeDoc?.id)
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .slice(0, 15)
            .map((c) => ({ ...c, messages: c.messages.slice(-30) })),
          callLogs: [],
        }
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(compact))
          this.storageWarning = true
          return true
        } catch {
          const minimal = {
            ...compact,
            conversations: compact.conversations.slice(0, 5).map((c) => ({ ...c, messages: c.messages.slice(-4) })),
          }
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(minimal))
            this.storageWarning = true
            return true
          } catch {
            // 保留上一次成功写入的快照；本次更改仍保留在当前内存态。
            this.storageWarning = true
            return false
          }
        }
      }
    },

    addDoc({ name, size, ext, text }) {
      if (typeof text !== 'string' || text.length > MAX_DOCUMENT_CHARACTERS) {
        throw new Error(`单份材料最多支持 ${MAX_DOCUMENT_CHARACTERS.toLocaleString()} 个字符，请拆分后上传`)
      }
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
      if (!this.docs.some((d) => d.id === id)) return
      this.activeDocId = id
      this.persist()
    },

    createConversation(docId, title, { reuseEmpty = false } = {}) {
      if (reuseEmpty) {
        const draft = this.conversations
          .filter((c) => c.docId === docId && c.messages.length === 0)
          .sort((a, b) => b.updatedAt - a.updatedAt)[0]
        if (draft) return draft
      }
      const conv = {
        id: uid(), docId,
        docName: this.docs.find((d) => d.id === docId)?.name || '未命名材料',
        title: cleanTitle(title) || '新会话',
        messages: [], createdAt: now(), updatedAt: now(),
      }
      this.conversations.unshift(conv)
      this.conversations = this.conversations.slice(0, MAX_CONVERSATIONS)
      this.persist()
      return conv
    },

    renameConversation(id, title) {
      const conv = this.conversations.find((c) => c.id === id)
      const next = cleanTitle(title)
      if (!conv || !next) return false
      conv.title = next
      conv.updatedAt = now()
      this.persist()
      return true
    },

    appendMessage(convId, message) {
      const conv = this.conversations.find((c) => c.id === convId)
      if (!conv) return
      conv.messages.push({ id: uid(), at: now(), ...message })
      if (conv.messages.length > MAX_MESSAGES_PER_CONVERSATION) {
        conv.messages.splice(0, conv.messages.length - MAX_MESSAGES_PER_CONVERSATION)
      }
      conv.updatedAt = now()
      if (conv.messages.length === 1 && message.role === 'user') {
        conv.title = cleanTitle(message.text).slice(0, 24) || conv.title
      }
      this.persist()
    },

    dropLastAssistant(convId) {
      const conv = this.conversations.find((c) => c.id === convId)
      if (!conv || !conv.messages.length) return false
      if (conv.messages[conv.messages.length - 1].role !== 'assistant') return false
      conv.messages.pop()
      conv.updatedAt = now()
      this.persist()
      return true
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
      const next = { ...this.agentConfig, ...patch }
      this.agentConfig = normalizeAgentConfig(next, this.agentConfig)
      this.persist()
    },

    saveTemplate(tpl) {
      const idx = this.templates.findIndex((t) => t.id === tpl.id)
      if (idx >= 0) this.templates[idx] = { ...this.templates[idx], ...tpl }
      else this.templates.push({ ...tpl, id: tpl.id || uid() })
      this.templates = normalizeTemplates(this.templates, [])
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
