/**
 * AI 服务适配层
 * - 可选地调用同源服务端代理（浏览器端不保存第三方密钥）
 * - 未配置或代理不可用时，使用基于当前材料的本地模拟
 */

const ASSISTANT_API_URL = (import.meta.env.VITE_ASSISTANT_API_URL || '').trim()
const REQUEST_TIMEOUT_MS = 25_000
const MAX_CONTEXT_CHARS = 12_000
const MAX_ANSWER_CHARS = 50_000
const CACHE_TTL_MS = 3 * 60_000
const MAX_CACHED_ANSWERS = 40
const serverAnswerCache = new Map()

export const hasServerProxy = Boolean(ASSISTANT_API_URL)

/* ── 文本处理 ─────────────────────────────────── */

const STOP_WORDS = new Set(['什么', '怎么', '为什么', '如何', '哪些', '这个', '那个', '一下', '可以', '请问', '解释'])

function splitSentences(text) {
  return text
    .replace(/\r/g, '')
    .split(/(?<=[。！？；!?;\n])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 10 && s.length <= 220)
}

const SIGNAL_WORDS = [
  '是指', '称为', '定义', '包括', '特点', '作用', '原理', '结构', '算法',
  '复杂度', '性质', '步骤', '区别', '优点', '缺点', '条件', '过程', '公式',
]

function scoreSentence(s) {
  let score = 0
  for (const w of SIGNAL_WORDS) if (s.includes(w)) score += 2
  if (/\d/.test(s)) score += 1
  if (s.length > 40) score += 1
  return score
}

function keywordsOf(text) {
  // 中文没有空格分隔，按 2–4 字滑窗生成候选片段；英文与数字整体保留
  const cleaned = String(text).replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, ' ').trim()
  if (!cleaned) return []
  const out = new Set()

  for (const token of cleaned.split(/\s+/)) {
    if (!token) continue
    if (/^[a-zA-Z0-9]+$/.test(token)) {
      if (token.length >= 2) out.add(token.toLowerCase())
      continue
    }
    if (token.length <= 4) {
      if (!STOP_WORDS.has(token)) out.add(token)
      continue
    }
    for (let len = 4; len >= 2; len--) {
      for (let i = 0; i + len <= token.length; i++) {
        const frag = token.slice(i, i + len)
        if (!STOP_WORDS.has(frag)) out.add(frag)
      }
    }
  }
  // 长片段优先，命中时权重更高
  return [...out].sort((a, b) => b.length - a.length).slice(0, 24)
}

function retrieve(text, question, topK = 3) {
  const sentences = splitSentences(text)
  const keys = keywordsOf(question)
  if (!keys.length) return []
  const scored = sentences.map((s, i) => {
    let hit = 0
    for (const k of keys) if (s.includes(k)) hit += k.length * k.length
    return { s, i, hit }
  })
  const matched = scored.filter((x) => x.hit > 0).sort((a, b) => b.hit - a.hit)
  if (!matched.length) return []
  const top = matched[0].hit
  // 只保留与最佳命中接近的句子，避免把弱相关句一起带出来
  return matched.filter((x) => x.hit >= top * 0.25).slice(0, topK)
}

function buildRelevantContext(doc, question) {
  const text = doc.text || ''
  const hits = question ? retrieve(text, question, 12) : []
  const relevant = hits.length
    ? hits.map((hit) => hit.s).join('\n')
    : splitSentences(text).slice(0, 20).join('\n')
  return relevant.slice(0, MAX_CONTEXT_CHARS)
}

function pickKeyPoints(text, limit = 6) {
  const sentences = splitSentences(text)
  const ranked = sentences
    .map((s, i) => ({ s, i, score: scoreSentence(s) }))
    .sort((a, b) => b.score - a.score)
  const picked = []
  const seen = new Set()
  for (const item of ranked) {
    const head = item.s.slice(0, 16)
    if (seen.has(head)) continue
    seen.add(head)
    picked.push(item)
    if (picked.length >= limit) break
  }
  return picked.sort((a, b) => a.i - b.i)
}

function tagOf(sentence) {
  if (/是指|称为|定义/.test(sentence)) return '定义'
  if (/步骤|过程|流程/.test(sentence)) return '流程'
  if (/复杂度|性能|效率/.test(sentence)) return '性能'
  if (/区别|优点|缺点|对比/.test(sentence)) return '对比'
  return '要点'
}

/* ── 答案构造 ─────────────────────────────────── */

function buildKeyPoints(doc) {
  const text = doc.text || ''
  if (text.length < 40) {
    return `## 材料内容不足\n\n当前材料可解析文本只有 ${text.length} 个字符，无法提炼有效考点。\n\n建议：换一份文字可复制的 PDF / TXT / Markdown，或直接粘贴章节内容。`
  }
  const points = pickKeyPoints(text, 6)
  const lines = points.map((p, idx) => {
    const body = p.s.replace(/^[\d一二三四五六七八九十]+[、.．]\s*/, '')
    return `${idx + 1}. **${tagOf(body)}**　${body}`
  })
  return [
    `## 考点提炼 · ${doc.name}`,
    '',
    `共识别 ${points.length} 个核心考点，按材料原顺序排列。`,
    '',
    ...lines,
    '',
    '> 建议复习顺序：先记定义类，再串流程类，最后做对比类。',
  ].join('\n')
}

function buildExercises(doc) {
  const text = doc.text || ''
  if (text.length < 40) {
    return `## 材料内容不足\n\n可解析文本仅 ${text.length} 个字符，无法生成习题。`
  }
  const points = pickKeyPoints(text, 4)
  const blocks = points.map((p, i) => {
    const body = p.s.replace(/^[\d一二三四五六七八九十]+[、.．]\s*/, '').slice(0, 80)
    return [
      `### 第 ${i + 1} 题（${tagOf(body)}）`,
      '',
      `阅读材料原句后作答：`,
      '',
      `> ${body}`,
      '',
      `**问**：这句话描述的核心是什么？请用一句话概括。`,
      '',
      `**参考答案**：${body.slice(0, 40)}${body.length > 40 ? '…' : ''}`,
      '',
    ].join('\n')
  })
  return [
    `## 习题生成 · ${doc.name}`,
    '',
    `依据材料原文生成 ${points.length} 道理解题，答案均可回溯到原文。`,
    '',
    ...blocks,
    '> 提示：可在对话中继续追问，系统只依据这份材料作答。',
  ].join('\n')
}

/* ── 追问承接 ─────────────────────────────────── */

// 这类问法不含材料术语，意图是「把上一轮说得更细」，不该按检索处理
const META_HINTS = [
  '例子', '举例', '具体', '详细', '展开', '再讲', '讲讲', '再说明',
  '通俗', '怎么理解', '解释一下', '说明一下', '是什么意思', '为什么',
]

function isMetaQuestion(question) {
  const t = String(question || '').replace(/\s/g, '')
  if (!t || t.length > 12) return false
  return META_HINTS.some((w) => t.includes(w))
}

// 从上一轮回答里取出正文行（剥掉编号、标签、引用符和出处后缀）
function bodyLinesOf(answer) {
  return String(answer || '')
    .split('\n')
    .map((l) => l
      .replace(/^[\s>*#-]+/, '')
      .replace(/\*\*/g, '')
      .replace(/^\d+[.、．]\s*/, '')
      .replace(/^(定义|要点|流程|性能|对比)[　\s]+/, '')
      .replace(/\s*——.*$/, '')
      .trim())
    .filter((l) => l.length >= 16 && !/^(共识别|建议|以上内容|按照助教|问题「|材料内容不足|在《|考点提炼|习题生成|章节小结)/.test(l))
    .slice(0, 4)
}

// 在材料原文里定位这句话，并取回前后相邻句
function contextAround(text, line, span = 1) {
  const sentences = splitSentences(text)
  // 用多个滑动窗口尝试，避免句首残留标记导致定位失败
  const heads = [line.slice(0, 12), line.slice(4, 16), line.slice(8, 20)].filter((h) => h.length >= 6)
  const idx = sentences.findIndex((s) => heads.some((h) => s.includes(h)))
  if (idx < 0) return null
  return {
    before: sentences.slice(Math.max(0, idx - span), idx),
    hit: sentences[idx],
    after: sentences.slice(idx + 1, idx + 1 + span),
  }
}

const trimDot = (s) => String(s).replace(/[。！？；]$/, '')

/* ── 推荐追问 ─────────────────────────────────── */

const TERM_HEAD_BAD = /^[的了是在和与或也都就而及其这那有为对把被从到着过们个些种所之因如但若则并又很更最]/
const TERM_TAIL_BAD = /[的了是在和与或也都就而及其这那有为对把被从到着过们个些种所之因如但若则并又很更最]$/
const FUNC_CHARS = /[的了是在和与或也都就而及其这那有为对把被从到着过们个些种所之因如但若则并又很更最]/

/** 滑窗会切出「调度的基」这类跨词碎片：首尾干净但中间夹着虚词，直接判为噪声 */
function isCleanTerm(w) {
  if (TERM_HEAD_BAD.test(w) || TERM_TAIL_BAD.test(w)) return false
  return !FUNC_CHARS.test(w.slice(1, -1))
}

const FUNC_SPLIT = /[的了是在和与或也都就而及其这那有为对把被从到着过们个些种所之因如但若则并又很更最]+/
const GENERIC = new Set([
  '材料', '内容', '部分', '情况', '问题', '方法', '过程', '时候', '方面', '一般',
  '同时', '因此', '可以', '没有', '需要', '进行', '使用', '通过', '根据', '例如',
  '比如', '以上', '以下', '其中', '目的', '结果', '条件', '方式', '步骤', '特点',
  '作用', '意义', '范围', '要求', '注意', '常见', '主要', '基本', '相关', '不同',
  '相同', '一定', '一些', '这种', '那种', '之间', '只能', '就是', '还有', '其次',
])

/**
 * 从材料中抽取真实存在过的术语，用于生成可点击的追问。
 * 生成的每个问题都含材料原词，点击后一定能在原文里命中。
 */
export function suggestFollowUps(doc, lastAnswer = '', limit = 3) {
  const text = doc?.text || ''
  if (text.length < 40) return []
  const sentences = splitSentences(text)
  if (!sentences.length) return []

  const freq = new Map()
  for (const s of sentences) {
    const seen = new Set()
    for (const m of s.matchAll(/[a-zA-Z][a-zA-Z0-9_-]{1,15}/g)) seen.add(m[0])
    // 先按虚词把句子切成实词段，整段优先作为候选；只有长段才回退到 4 字滑窗，
    // 这样「时间片轮转」不会掉成「时间片轮」这种半截词。
    for (const run of s.matchAll(/[\u4e00-\u9fa5]+/g)) {
      for (const part of run[0].split(FUNC_SPLIT)) {
        if (part.length < 2 || GENERIC.has(part)) continue
        if (part.length <= 6) {
          seen.add(part)
          continue
        }
        for (let i = 0; i + 4 <= part.length; i++) {
          const w = part.slice(i, i + 4)
          if (isCleanTerm(w) && !GENERIC.has(w)) seen.add(w)
        }
      }
    }
    for (const w of seen) freq.set(w, (freq.get(w) || 0) + 1)
  }

  const total = sentences.length
  // 几乎每句都出现的词（例如整篇都在讲的主题词）区分度低，降权处理
  const weightOf = ([w, n]) => {
    const cover = n / total
    const penalty = cover > 0.5 ? 0.35 : 1
    return n * w.length * penalty
  }
  const byWeight = (arr) => arr.sort((a, b) => weightOf(b) - weightOf(a))
  const entries = [...freq.entries()].filter(([, n]) => n >= 2)
  const en = byWeight(entries.filter(([w]) => /^[a-zA-Z]/.test(w)))
  const cn = byWeight(entries.filter(([w]) => !/^[a-zA-Z]/.test(w)))

  // 英文/命令类词最准，优先；中文片段补充，并去掉被更长词包含的碎片
  const terms = []
  for (const [w] of [...en, ...cn]) {
    if (terms.some((p) => p.includes(w) || w.includes(p))) continue
    terms.push(w)
    if (terms.length >= limit) break
  }
  if (!terms.length) {
    return sentences.slice(0, limit).map((s) => `材料里「${trimDot(s).slice(0, 14)}…」这句怎么理解？`)
  }

  // 英文/命令类问「怎么用」，中文概念类问「再讲讲」，避免「根结点怎么用」这种别扭说法
  const isCommand = (t) => /^[a-zA-Z]/.test(t)
  const forms = [
    (t) => `${t} 是什么？`,
    (t) => (isCommand(t) ? `${t} 怎么用？` : `再讲讲 ${t}`),
    (t) => `材料里关于 ${t} 的关键点有哪些？`,
  ]
  return terms.map((t, i) => forms[i % forms.length](t))
}

/* ── 答案构造 ─────────────────────────────────── */

function buildAnswer(doc, question, lastAnswer) {
  const text = doc.text || ''
  const hits = retrieve(text, question)

  if (hits.length) {
    const lines = hits.map((h) => `> ${trimDot(h.s)}　—— 材料第 ${h.i + 1} 句`)
    return [
      `## 关于「${question}」`,
      '',
      `在《${doc.name}》中找到 ${hits.length} 处相关表述：`,
      '',
      ...lines,
      '',
      '**归纳**：' + hits.map((h) => trimDot(h.s)).join('；') + '。',
      '',
      '> 以上内容均来自材料原文，未做外部补充。',
    ].join('\n')
  }

  // 没命中，但问法是「说得更细一点」时，接着上一轮原文展开，而不是直接拒答
  if (isMetaQuestion(question)) {
    for (const line of bodyLinesOf(lastAnswer)) {
      const ctx = contextAround(text, line)
      if (!ctx) continue
      return [
        `## 关于「${question}」`,
        '',
        '这一问是要把上一轮的内容说得更具体。材料里没有单独举的例子，下面把相关原文连同上下文一并列出，对照着看更清楚：',
        '',
        ...ctx.before.map((s) => `> ${trimDot(s)}`),
        `> **${trimDot(ctx.hit)}**`,
        ...ctx.after.map((s) => `> 　${trimDot(s)}`),
        '',
        '> 材料原文没有举例，这里不做外部补充。需要更多细节，可以换一种问法，或点下面的推荐问题。',
      ].join('\n')
    }
  }

  return [
    '## 材料中未涉及',
    '',
    `问题「${question}」在《${doc.name}》中没有找到对应内容。`,
    '',
    '这份材料只覆盖了一部分内容。下面推荐的问题都能在材料原文里找到依据，点一条继续；也可以换个说法再问，或上传包含该知识点的讲义。',
  ].join('\n')
}

/* ── 流式输出 ─────────────────────────────────── */

function chunkText(text, min = 14, max = 26) {
  const chunks = []
  let i = 0
  while (i < text.length) {
    const size = min + Math.floor(Math.random() * (max - min))
    chunks.push(text.slice(i, i + size))
    i += size
  }
  return chunks
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function requestServerAnswer({ doc, command, question, lastAnswer, agentConfig }) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(ASSISTANT_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        command: command || '',
        question: question || '',
        lastAnswer: (lastAnswer || '').slice(0, 2_000),
        agentConfig,
        document: { name: doc.name || '', context: buildRelevantContext(doc, question) },
      }),
    })
    if (!response.ok) {
      const error = new Error(`服务端返回 ${response.status}`)
      error.retryable = response.status === 408 || response.status === 429 || response.status >= 500
      throw error
    }
    const payload = await response.json()
    if (typeof payload?.answer !== 'string' || !payload.answer.trim()) {
      throw new Error('服务端没有返回有效答案')
    }
    if (payload.answer.length > MAX_ANSWER_CHARS) throw new Error('服务端答案超出长度上限')
    return {
      answer: payload.answer.trim(),
      tokens: Number.isFinite(payload.usage?.total_tokens) && payload.usage.total_tokens >= 0
        ? Math.floor(payload.usage.total_tokens)
        : null,
    }
  } finally {
    clearTimeout(timeout)
  }
}

function serverCacheKey({ doc, command, question, lastAnswer, agentConfig }) {
  return JSON.stringify([doc.id, command || '', question || '', lastAnswer || '', agentConfig || {}])
}

function rememberServerAnswer(key, value) {
  serverAnswerCache.delete(key)
  serverAnswerCache.set(key, { ...value, expiresAt: Date.now() + CACHE_TTL_MS })
  while (serverAnswerCache.size > MAX_CACHED_ANSWERS) {
    serverAnswerCache.delete(serverAnswerCache.keys().next().value)
  }
}

/** @returns {AsyncGenerator<string>} 逐段产出的文本 */
export async function* streamAnswer({ doc, command, question, lastAnswer, agentConfig, onMode, onUsage }) {
  let full = ''
  let mode = 'mock'
  let tokenUsage = null

  if (ASSISTANT_API_URL && agentConfig?.enabled !== false) {
    const key = serverCacheKey({ doc, command, question, lastAnswer, agentConfig })
    const cached = serverAnswerCache.get(key)
    if (cached && cached.expiresAt > Date.now()) {
      full = cached.answer
      mode = 'cache'
      serverAnswerCache.delete(key)
      serverAnswerCache.set(key, cached)
    } else {
      if (cached) serverAnswerCache.delete(key)
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = await requestServerAnswer({ doc, command, question, lastAnswer, agentConfig })
          full = result.answer
          tokenUsage = result.tokens
          mode = 'server'
          rememberServerAnswer(key, { answer: full, tokens: result.tokens })
          break
        } catch (error) {
          const retryable = error?.name === 'AbortError' || error?.retryable || error instanceof TypeError
          if (attempt === 0 && retryable) continue
          full = ''
        }
      }
    }
  }

  if (!full) {
    if (command === '考点提炼') full = buildKeyPoints(doc)
    else if (command === '习题生成') full = buildExercises(doc)
    else if (command === '章节小结') full = buildKeyPoints(doc).replace('考点提炼', '章节小结')
    else full = buildAnswer(doc, question || command || '这份材料的重点', lastAnswer)
  }
  onMode?.(mode)
  onUsage?.(tokenUsage, mode === 'cache' ? 'cached' : tokenUsage === null ? 'estimated' : 'reported')

  for (const chunk of chunkText(full)) {
    await sleep(18 + Math.random() * 16)
    yield chunk
  }
}

/* ── 文件解析 ─────────────────────────────────── */

const TEXT_EXT = ['txt', 'md', 'markdown', 'csv', 'json', 'html', 'htm']

export async function parseFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  if (!TEXT_EXT.includes(ext)) {
    throw new Error(`暂不支持 .${ext} 格式，请上传 ${TEXT_EXT.join(' / ')} 文件`)
  }
  if (file.size > 2 * 1024 * 1024) throw new Error('单个文件不能超过 2 MB')
  const text = await file.text()
  if (!text.trim()) throw new Error('文件内容为空，换一份再试')
  if (text.length > 400_000) throw new Error('单份材料最多支持 400,000 个字符，请拆分后上传')
  return { name: file.name, size: file.size, ext, text }
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
