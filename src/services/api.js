/**
 * AI 服务适配层
 * - 可选地调用同源服务端代理（浏览器端不保存第三方密钥），优先走流式输出
 * - 未配置或代理不可用时，使用基于当前材料的本地检索
 */

const ASSISTANT_API_URL = (import.meta.env.VITE_ASSISTANT_API_URL || '').trim()
const REQUEST_TIMEOUT_MS = 25_000
const MAX_CONTEXT_CHARS = 3_800
const MAX_ANSWER_CHARS = 50_000
const CACHE_TTL_MS = 3 * 60_000
const MAX_CACHED_ANSWERS = 40
const serverAnswerCache = new Map()

export const hasServerProxy = Boolean(ASSISTANT_API_URL)
export const MIN_DOCUMENT_CHARACTERS = 40

/* ── 文本处理 ─────────────────────────────────── */

function normalizeText(raw) {
  return String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
}

/** 去掉行首的 Markdown 标记，避免标题符号混进句子与引用 */
function stripLineMarks(line) {
  return line
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/^\s{0,3}>\s?/, '')
    .replace(/^\s{0,3}(?:[-*+•]|\d+[.、)）])\s+/, '')
    .trim()
}

/**
 * 把材料切成带「原句序号」的句子。
 * 序号按材料出现顺序从 1 连续编号，不因句子过短被过滤而跳号，
 * 这样答案里的「材料第 N 句」能对回原文。
 * @returns {{ text: string, no: number }[]}
 */
export function splitSentences(text) {
  const sentences = []
  for (const rawLine of normalizeText(text).split('\n')) {
    const line = stripLineMarks(rawLine)
    if (!line) continue
    // 中文句末标点直接切；英文句号只在后面跟空白+大写/数字/引号时切，避免切开 3.14、Node.js
    const parts = line
      .split(/(?<=[。！？；!?;])\s*|(?<=\.)\s+(?=[A-Z0-9"'(\[])/)
      .map((s) => s.trim())
      .filter(Boolean)
    for (const part of parts) sentences.push({ text: part, no: sentences.length + 1 })
  }
  return sentences
}

const MIN_SENTENCE_CHARS = 8
const MAX_SENTENCE_CHARS = 260

function pushPiece(out, text, no) {
  const t = text.trim()
  if (t.length >= MIN_SENTENCE_CHARS) out.push({ text: t, no })
}

/** 参与检索/摘录的句子：过短的跳过；过长的按逗号等切成片段并沿用原句序号 */
function candidateSentences(sentences) {
  const out = []
  for (const s of sentences) {
    if (s.text.length < MIN_SENTENCE_CHARS) continue
    if (s.text.length <= MAX_SENTENCE_CHARS) { out.push(s); continue }
    const pieces = s.text.split(/(?<=[，,、：:；;])\s*/)
    let buf = ''
    for (const piece of pieces) {
      if (!buf) buf = piece
      else if (buf.length + piece.length <= 180) buf += piece
      else { pushPiece(out, buf, s.no); buf = piece }
    }
    if (buf) pushPiece(out, buf, s.no)
  }
  return out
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

/* ── 问题关键词 ───────────────────────────────── */

const STOP_WORDS = new Set([
  '什么', '怎么', '为什么', '如何', '哪些', '这个', '那个', '一下', '可以', '请问', '解释',
  '材料', '文档', '内容', '关键点', '重点', '要点', '主要', '时候', '问题', '说明', '分析',
  '理解', '含义', '意思', '作用', '概念', '定义', '关于', '里面', '这份', '这段', '这篇',
  '有哪些', '有什么', '是什么', '怎么样', '区别', '联系', '举例', '例子', '具体', '详细',
])

const FUNC_HEAD = /^[的了是在有中里上下吗呢啊吧和与及或对把被从到为之于其该本这那个些种所也都就还又很更最]+/
const FUNC_TAIL = /[的了是在有中里上下吗呢啊吧和与及或对把被从到为之于其该本这那个些种所也都就还又很更最]+$/

// 问句里的套话，先剔除再提关键词，避免「材料」「关键点」这类词把无关句子顶上来
const QUESTION_NOISE = /(材料里|材料中|根据材料|这份材料|文档里|文档中|原文中|文中|关键点|知识点|主要内容|有哪些|有什么|是什么|什么是|什么意思|怎么理解|如何理解|为什么|怎么样|怎么用|怎么|如何|请解释|解释一下|请说明|说说|讲讲|谈谈|介绍一下|关于|对于|以及|或者|还是|区别|联系|举例|例子|具体|详细|展开|通俗|一下|请问|包含|包括)/g

const EN_STOP = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'which', 'how', 'why', 'are', 'is',
  'was', 'were', 'been', 'have', 'has', 'had', 'you', 'your', 'can', 'could', 'should', 'would',
  'about', 'into', 'onto', 'than', 'then', 'there', 'their', 'they', 'them', 'its', 'it', 'of',
  'in', 'on', 'to', 'a', 'an', 'be', 'do', 'does', 'did', 'or', 'as', 'by', 'at', 'if', 'not',
  'no', 'but', 'so', 'we', 'our', 'us', 'me', 'my',
])

function keywordsOf(question) {
  const cleaned = normalizeText(question).toLowerCase()
    .replace(QUESTION_NOISE, ' ')
    .replace(/[^\u4e00-\u9fa5a-z0-9_+#.-]+/g, ' ')
  const out = new Set()

  for (const rawToken of cleaned.split(/\s+/)) {
    const token = rawToken.replace(FUNC_HEAD, '').replace(FUNC_TAIL, '')
    if (!token) continue
    if (/^[a-z0-9_+#.-]+$/.test(token)) {
      const t = token.replace(/^[.-]+|[.-]+$/g, '')
      if (t.length >= 2 && !EN_STOP.has(t)) out.add(t)
      continue
    }
    // 中英混排（如「httpClient协议」）：英文片段单独保留，中文部分再滑窗
    for (const m of token.matchAll(/[a-z][a-z0-9_+#.-]{1,}/g)) {
      const t = m[0].replace(/[.-]+$/, '')
      if (t.length >= 2 && !EN_STOP.has(t)) out.add(t)
    }
    const cn = token.replace(/[a-z0-9_+#.-]+/g, '')
    if (cn.length < 2) continue
    if (cn.length <= 4) {
      if (!STOP_WORDS.has(cn)) out.add(cn)
      continue
    }
    for (let len = 4; len >= 2; len--) {
      for (let i = 0; i + len <= cn.length; i++) {
        const frag = cn.slice(i, i + len)
        if (STOP_WORDS.has(frag) || FUNC_HEAD.test(frag) || FUNC_TAIL.test(frag)) continue
        out.add(frag)
      }
    }
  }
  // 长片段优先，命中时权重更高；限制数量避免长问题拖慢检索
  return [...out].sort((a, b) => b.length - a.length).slice(0, 20)
}

const ASCII_KEY = /^[a-z0-9_+#.-]+$/
const regexEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 预编译关键词的匹配器：英文/标识符按词边界、忽略大小写，中文按包含 */
function buildMatchers(question) {
  return keywordsOf(question).map((key) => {
    if (!ASCII_KEY.test(key)) {
      return { len: key.length, test: (hay) => hay.includes(key) }
    }
    const re = new RegExp(`(?<![a-z0-9_])${regexEscape(key)}(?![a-z0-9_])`)
    return { len: key.length, test: (hay) => re.test(hay) }
  })
}

function retrieve(sentences, question, topK = 3) {
  const matchers = buildMatchers(question)
  if (!matchers.length) return []
  const scored = []
  for (const c of candidateSentences(sentences)) {
    const hay = c.text.toLowerCase()
    let hit = 0
    for (const m of matchers) if (m.test(hay)) hit += m.len * m.len
    if (hit > 0) scored.push({ text: c.text, no: c.no, hit })
  }
  if (!scored.length) return []
  scored.sort((a, b) => b.hit - a.hit || a.no - b.no)
  const top = scored[0].hit
  const seenNo = new Set()
  const out = []
  // 只保留与最佳命中接近的句子，避免把弱相关句一起带出来
  for (const item of scored) {
    if (item.hit < top * 0.25) break
    if (seenNo.has(item.no)) continue
    seenNo.add(item.no)
    out.push(item)
    if (out.length >= topK) break
  }
  return out
}

/**
 * 给服务端模型的材料上下文：按原文顺序编号，命中句带前后各一句。
 * 编号与前端「材料第 N 句」一致，模型引用时可直接沿用。
 */
function buildRelevantContext(doc, question) {
  const sentences = splitSentences(doc.text || '')
  const total = sentences.length
  if (!total) return { context: '', sentenceCount: 0 }
  const byNo = new Map(sentences.map((s) => [s.no, s.text]))

  let picked = []
  if (question) {
    const hits = retrieve(sentences, question, 6)
    if (hits.length) {
      const nos = new Set()
      for (const h of hits) {
        for (let d = -1; d <= 1; d++) {
          const n = h.no + d
          if (n >= 1 && n <= total) nos.add(n)
        }
      }
      picked = [...nos].sort((a, b) => a - b).map((n) => ({ no: n, text: byNo.get(n) }))
    }
  }
  if (!picked.length) {
    // 指令类问题或检索未命中：按信息量在全文中抽样，避免只截取开头
    const ranked = candidateSentences(sentences)
      .map((c) => ({ ...c, score: scoreSentence(c.text) }))
      .sort((a, b) => b.score - a.score || a.no - b.no)
    const seenNo = new Set()
    for (const c of ranked) {
      if (seenNo.has(c.no)) continue
      seenNo.add(c.no)
      picked.push(c)
      if (picked.length >= 14) break
    }
    picked.sort((a, b) => a.no - b.no)
  }

  const lines = []
  let used = 0
  for (const p of picked) {
    if (!p.text) continue
    const line = `第 ${p.no} 句：${p.text}`
    if (used + line.length > MAX_CONTEXT_CHARS) break
    lines.push(line)
    used += line.length + 1
  }
  return { context: lines.join('\n'), sentenceCount: total }
}

function pickKeyPoints(sentences, limit = 6) {
  const ranked = candidateSentences(sentences)
    .map((c) => ({ ...c, score: scoreSentence(c.text) }))
    .sort((a, b) => b.score - a.score || a.no - b.no)
  const picked = []
  const seen = new Set()
  for (const item of ranked) {
    const head = item.text.slice(0, 16)
    if (seen.has(head)) continue
    seen.add(head)
    picked.push(item)
    if (picked.length >= limit) break
  }
  return picked.sort((a, b) => a.no - b.no)
}

function tagOf(sentence) {
  if (/是指|称为|定义/.test(sentence)) return '定义'
  if (/步骤|过程|流程/.test(sentence)) return '流程'
  if (/复杂度|性能|效率/.test(sentence)) return '性能'
  if (/区别|优点|缺点|对比/.test(sentence)) return '对比'
  return '要点'
}

const stripOrdinal = (s) => s.replace(/^[\d一二三四五六七八九十]+[、.．)]\s*/, '')

/* ── 答案构造（本地检索） ─────────────────────── */

function buildKeyPoints(doc, label = '考点提炼') {
  const text = normalizeText(doc.text)
  if (text.trim().length < MIN_DOCUMENT_CHARACTERS) {
    return `## 材料内容不足\n\n当前材料可解析文本只有 ${text.trim().length} 个字符，无法提炼有效考点。\n\n建议：换一份文字可复制的 PDF / TXT / Markdown，或直接粘贴章节内容。`
  }
  const sentences = splitSentences(text)
  const points = pickKeyPoints(sentences, 6)
  if (!points.length) {
    return `## 材料内容不足\n\n材料里没有找到可以提炼的完整句子，换一份内容更完整的材料再试。`
  }
  const lines = points.map((p, idx) => {
    const body = stripOrdinal(p.text)
    return `${idx + 1}. **${tagOf(body)}**　${body}`
  })
  const isKp = label === '考点提炼'
  const countText = isKp ? '个核心考点' : '条要点'
  return [
    `## ${label} · ${doc.name}`,
    '',
    `共为这份材料整理了 ${points.length} ${countText}，按原文顺序排列。`,
    '',
    ...lines,
    '',
    isKp
      ? '> 建议复习顺序：先记定义类，再串流程类，最后做对比类。'
      : label === '章节小结'
        ? '> 建议复习顺序：先过一遍定义与要点，再对照原文把流程和对比类内容串起来。'
        : '> 以上要点均来自材料原文，可回到对话里继续追问细节。',
  ].join('\n')
}

function questionOfTag(tag) {
  if (tag === '流程') return '请按顺序说明这句话描述的关键步骤，并指出最容易遗漏的一步。'
  if (tag === '对比') return '请说明这句话涉及的两个概念有什么区别，各自的适用场景是什么。'
  if (tag === '性能') return '这句话对性能或复杂度的结论是什么？请用自己的话解释原因。'
  return '这句话描述的核心是什么？请用一句话概括。'
}

function buildExercises(doc) {
  const text = normalizeText(doc.text)
  if (text.trim().length < MIN_DOCUMENT_CHARACTERS) {
    return `## 材料内容不足\n\n可解析文本仅 ${text.trim().length} 个字符，无法生成习题。`
  }
  const points = pickKeyPoints(splitSentences(text), 4)
  if (!points.length) {
    return `## 材料内容不足\n\n材料里没有找到可以出题的完整句子，换一份内容更完整的材料再试。`
  }
  const blocks = points.map((p, i) => {
    const body = stripOrdinal(p.text)
    return [
      `### 第 ${i + 1} 题（${tagOf(body)}）`,
      '',
      `> ${body}　—— 材料第 ${p.no} 句`,
      '',
      `**问**：${questionOfTag(tagOf(body))}`,
      '',
      `**参考答案**：${body}`,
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
  '例子', '举例', '具体', '详细', '展开', '再讲', '讲讲', '再说明', '再说', '细讲', '然后呢',
  '通俗', '怎么理解', '解释一下', '说明一下', '是什么意思', '为什么', '怎么会', '不太懂', '没懂',
]

function isMetaQuestion(question) {
  const t = String(question || '').replace(/[\s，。？！?!,.、]/g, '')
  if (!t || t.length > 14) return false
  return META_HINTS.some((w) => t.includes(w))
}

// 从上一轮回答里取出正文行（剥掉编号、标签、引用符和出处后缀）
function bodyLinesOf(answer) {
  return normalizeText(answer)
    .split('\n')
    .map((l) => l
      .replace(/^[\s>*#-]+/, '')
      .replace(/\*\*/g, '')
      .replace(/^\d+[.、．]\s*/, '')
      .replace(/^(定义|要点|流程|性能|对比)[　\s]+/, '')
      .replace(/\s*——.*$/, '')
      .trim())
    .filter((l) => l.length >= 16 && !/^(共识别|共为这份材料整理|建议|以上内容|按照助教|问题「|材料内容不足|在《|考点提炼|习题生成|章节小结|这一问|要点归纳|在《)/.test(l))
    .slice(0, 4)
}

// 在材料原文里定位这句话，并取回前后相邻句
function contextAround(sentences, line, span = 1) {
  // 用多个滑动窗口尝试，避免句首残留标记导致定位失败
  const heads = [line.slice(0, 12), line.slice(4, 16), line.slice(8, 20)].filter((h) => h.length >= 6)
  const idx = sentences.findIndex((s) => heads.some((h) => s.text.includes(h)))
  if (idx < 0) return null
  return {
    before: sentences.slice(Math.max(0, idx - span), idx),
    hit: sentences[idx],
    after: sentences.slice(idx + 1, idx + 1 + span),
  }
}

const trimDot = (s) => String(s).replace(/[。！？；]$/, '')
const shortQuestion = (q) => {
  const t = String(q || '').replace(/\s+/g, ' ').trim()
  return t.length > 36 ? `${t.slice(0, 36)}…` : t
}

/* ── 推荐追问 ─────────────────────────────────── */

const TERM_HEAD_BAD = /^[的了是在和与或也都就而及其这那有为对把被从到着过们个些种所之因如但若则并又很最]/
const TERM_TAIL_BAD = /[的了是在和与或也都就而及其这那有为对把被从到着过们个些种所之因如但若则并又很最]$/
const FUNC_CHARS = /[的了是在和与或也都就而及其这那有为对把被从到着过们个些种所之因如但若则并又很最]/

/** 滑窗会切出「调度的基」这类跨词碎片：首尾干净但中间夹着虚词，直接判为噪声 */
function isCleanTerm(w) {
  if (TERM_HEAD_BAD.test(w) || TERM_TAIL_BAD.test(w)) return false
  return !FUNC_CHARS.test(w.slice(1, -1))
}

// 注意：「更」不能当虚词切，否则「变更控制 / 更新」会被切碎成「历史变」这类半截词
const FUNC_SPLIT = /[的了是在和与或也都就而及其这那有为对把被从到着过们个些种所之因如但若则并又很最]+/
// 双字动词/介词先把句子断开，避免「版本控制用于记录文件」被滑窗切成「本控制用」这种跨词碎片
const SPLIT_WORDS = /包括|包含|要求|支持|提供|实现|完成|保证|采用|使用|通过|根据|按照|针对|围绕|基于|属于|具有|成为|作为|分为|用于|用来|可以|能够|需要|应该|必须|促进|推动|提高|提升|增强|加强|降低|减少|避免|防止|进行|开展|强调|展示|改进|识别|发现|鼓励|允许|帮助|满足|符合|达到|保持|建立|形成|构成|导致|引起|造成|影响|反映|体现|代表|标志|意味|表示|表明|指出|贯穿/g
// 切段后常残留「版本控制用」这类单字动词/介词尾巴，去掉后再作为候选术语
const EDGE_TRIM = /^[用于把将使让给向跟以等由经得地着]+|[用于把将使让给向跟以等由经得地着]+$/g
const cleanPart = (part) => (part.length >= 3 ? part.replace(EDGE_TRIM, '') : part)

// 段首常见动词：整段是动宾短语时（如「促进知识共享」「贯穿软件生命周期」），
// 去掉动词再当术语，避免把动词短语做成追问按钮
const VERB_PREFIX = /^(?:包括|包含|属于|具有|成为|作为|分为|用于|采用|使用|通过|根据|按照|针对|围绕|基于|以及|并且|或者|但是|所以|如果|那么|虽然|即使|由于|为了|以便|从而|进而|此外|另外|通常|往往|可能|应该|必须|能够|值得|促进|推动|提高|提升|增强|加强|降低|减少|增加|避免|防止|保证|确保|完成|实现|进行|开展|提供|支持|强调|展示|改进|识别|发现|鼓励|允许|帮助|方便|满足|符合|达到|保持|建立|形成|构成|导致|引起|造成|影响|决定|反映|体现|代表|标志|意味|说明|表示|表明|指出|认为|主张|贯穿|要求|需要|可以|记录|验证|评审|批准|修改|开发|设计)/
const stripVerb = (part) => {
  if (part.length < 3) return part
  const next = part.replace(VERB_PREFIX, '')
  return next.length >= 2 ? next : part
}
const GENERIC = new Set([
  '材料', '内容', '部分', '情况', '问题', '方法', '过程', '时候', '方面', '一般',
  '同时', '因此', '可以', '没有', '需要', '进行', '使用', '通过', '根据', '例如',
  '比如', '以上', '以下', '其中', '目的', '结果', '条件', '方式', '步骤', '特点',
  '作用', '意义', '范围', '要求', '注意', '常见', '主要', '基本', '相关', '不同',
  '相同', '一定', '一些', '这种', '那种', '之间', '只能', '就是', '还有', '其次',
  '首先', '然后', '最后', '说明', '解释', '理解', '知识', '内容', '阶段', '时间',
  '批准', '评审', '修改', '开发', '设计', '记录', '验证', '展示', '改进', '强调',
  '促进', '发现', '同步', '识别', '分为', '用于', '支持', '提供', '实现', '完成',
  '保证', '提高', '减少', '增加', '出现', '发生', '存在', '具有', '属于', '成为',
  '作为', '按照', '针对', '围绕', '基于', '包括', '包含', '以及', '并且', '或者',
  '但是', '所以', '如果', '那么', '虽然', '即使', '由于', '为了', '以便', '从而',
  '进而', '此外', '另外', '通常', '往往', '可能', '应该', '必须', '能够', '值得', '常用',
  '优点', '缺点', '优势', '劣势', '原因', '理由', '效果', '好处', '坏处',
])

/**
 * 从材料中抽取真实存在过的术语，用于生成可点击的追问。
 * 生成的每个问题都含材料原词，点击后一定能在原文里命中；优先上一轮回答里出现过的词。
 */
export function suggestFollowUps(doc, lastAnswer = '', limit = 3) {
  const text = normalizeText(doc?.text)
  if (text.trim().length < MIN_DOCUMENT_CHARACTERS) return []
  const sentences = splitSentences(text)
  const candidates = candidateSentences(sentences)
  if (!candidates.length) return []
  const answer = normalizeText(lastAnswer)

  const freq = new Map()
  for (const s of candidates) {
    const seen = new Set()
    for (const m of s.text.matchAll(/[a-zA-Z][a-zA-Z0-9_+#.-]{1,23}/g)) {
      const w = m[0].replace(/[.-]+$/, '')
      if (w.length >= 2) seen.add(w)
    }
    // 先按虚词把句子切成实词段，整段优先作为候选；只有长段才回退到 4 字滑窗，
    // 这样「时间片轮转」不会掉成「时间片轮」这种半截词。
    for (const run of s.text.matchAll(/[\u4e00-\u9fa5]+/g)) {
      for (const piece of run[0].replace(SPLIT_WORDS, ' ').split(FUNC_SPLIT)) {
        // SPLIT_WORDS 把双字动词换成了空格，按空白再切一次，避免「主要 版本控制」被当成一个长词滑窗
        for (const rawPart of piece.split(/\s+/)) {
          const part = stripVerb(cleanPart(rawPart.trim()))
          if (part.length < 2 || GENERIC.has(part)) continue
          if (part.length <= 6) { seen.add(part); continue }
          for (let i = 0; i + 4 <= part.length; i++) {
            const w = part.slice(i, i + 4)
            if (isCleanTerm(w) && !GENERIC.has(w)) seen.add(w)
          }
        }
      }
    }
    for (const w of seen) freq.set(w, (freq.get(w) || 0) + 1)
  }

  const total = candidates.length
  const scoreOf = ([w, n]) => {
    const cover = n / total
    const penalty = cover > 0.5 ? 0.35 : 1
    const inAnswer = answer && answer.includes(w) ? 1.8 : 1
    const lenBoost = w.length >= 3 ? 1.15 : 0.65
    return n * w.length * penalty * inAnswer * lenBoost
  }
  const entries = [...freq.entries()].filter(([w, n]) => n >= 2 || (answer && answer.includes(w)))
  const sorted = entries.sort((a, b) => scoreOf(b) - scoreOf(a))
  const inAnswer = sorted.filter(([w]) => answer.includes(w))
  const rest = sorted.filter(([w]) => !answer.includes(w) && (w.length >= 3 || (freq.get(w) || 0) >= 3))

  const terms = []
  const take = (list) => {
    for (const [w] of list) {
      if (terms.length >= limit) return
      const lower = w.toLowerCase()
      if (terms.some((p) => p.toLowerCase().includes(lower) || lower.includes(p.toLowerCase()))) continue
      if (/^[a-z]/.test(w) && w.length < 3) continue
      terms.push(w)
    }
  }
  take(inAnswer)
  take(rest)

  if (!terms.length) {
    return candidates.slice(0, limit).map((s) => `材料里「${trimDot(s.text).slice(0, 14)}…」这句怎么理解？`)
  }

  // 英文/命令类问「怎么用」，中文概念类问「怎么理解」，避免「根结点怎么用」这种别扭说法
  const isEn = (t) => /^[a-zA-Z0-9]/.test(t)
  const forms = [
    (t) => `${t} 是什么？`,
    (t) => (isEn(t) ? `${t} 怎么用？` : `「${t}」怎么理解？`),
    (t) => `材料里关于 ${t} 的关键点有哪些？`,
  ]
  return terms.map((t, i) => forms[i % forms.length](t))
}

/* ── 答案构造 ─────────────────────────────────── */

function buildAnswer(doc, question, lastAnswer) {
  const sentences = splitSentences(doc.text || '')
  const hits = retrieve(sentences, question)

  if (hits.length) {
    const lines = hits.map((h) => `> ${trimDot(h.text)}　—— 材料第 ${h.no} 句`)
    const summary = hits.map((h) => `- ${trimDot(h.text)}`).join('\n')
    return [
      `## 结论`,
      '',
      `在《${doc.name}》中找到 ${hits.length} 处相关表述：`,
      '',
      ...lines,
      '',
      '**要点归纳**',
      summary,
      '',
      '> 以上内容均来自材料原文，未做外部补充。',
    ].join('\n')
  }

  // 没命中，但问法是「说得更细一点」时，接着上一轮原文展开，而不是直接拒答
  if (isMetaQuestion(question)) {
    for (const line of bodyLinesOf(lastAnswer)) {
      const ctx = contextAround(sentences, line)
      if (!ctx) continue
      return [
        `## 关于「${shortQuestion(question)}」`,
        '',
        '这一问是想把上一轮的内容说得更具体。材料里没有单独展开的段落，下面把相关原文连同上下文一并列出，对照着看更清楚：',
        '',
        ...ctx.before.map((s) => `> ${trimDot(s.text)}　—— 材料第 ${s.no} 句`),
        `> **${trimDot(ctx.hit.text)}**　—— 材料第 ${ctx.hit.no} 句`,
        ...ctx.after.map((s) => `> ${trimDot(s.text)}　—— 材料第 ${s.no} 句`),
        '',
        '> 以上为材料原文节选，未做外部补充。需要更多细节，可以换一种问法，或点下面的推荐问题。',
      ].join('\n')
    }
  }

  return [
    '## 材料中未涉及',
    '',
    `问题「${shortQuestion(question)}」在《${doc.name}》中没有找到对应内容。`,
    '',
    '这份材料只覆盖了一部分内容。下面推荐的问题都能在材料原文里找到依据，点一条继续；也可以换个说法再问，或上传包含该知识点的讲义。',
  ].join('\n')
}

/* ── 流式输出 ─────────────────────────────────── */

function abortError() {
  try {
    return new DOMException('已停止生成', 'AbortError')
  } catch {
    const err = new Error('已停止生成')
    err.name = 'AbortError'
    return err
  }
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError()
}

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

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return }
    const onAbort = () => { clearTimeout(timer); reject(abortError()) }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * 请求服务端代理。优先走 SSE 流式（text/event-stream），
 * 对只返回 JSON 的旧代理保持兼容，逐个 delta 产出文本。
 */
async function* requestServerStream({ doc, command, question, lastAnswer, agentConfig, signal, apiUrl }) {
  const controller = new AbortController()
  let timedOut = false
  let timer = null
  const arm = () => {
    clearTimeout(timer)
    timer = setTimeout(() => { timedOut = true; controller.abort() }, REQUEST_TIMEOUT_MS)
  }
  const forwardAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) throw abortError()
    signal.addEventListener('abort', forwardAbort, { once: true })
  }
  let full = ''
  let tokens = null

  try {
    const { context, sentenceCount } = buildRelevantContext(doc, question)
    arm()
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        command: command || '',
        question: question || '',
        lastAnswer: (lastAnswer || '').slice(0, 2_000),
        agentConfig,
        stream: true,
        document: { name: doc.name || '', context, sentenceCount },
      }),
    })
    arm()
    if (!response.ok) {
      const error = new Error(`服务端返回 ${response.status}`)
      error.retryable = response.status === 408 || response.status === 429 || response.status >= 500
      throw error
    }

    const type = (response.headers.get('content-type') || '').toLowerCase()
    if (type.includes('text/event-stream') && response.body) {
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          arm()
          buf += decoder.decode(value, { stream: true })
          let idx
          while ((idx = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, idx)
            buf = buf.slice(idx + 2)
            for (const line of block.split('\n')) {
              const trimmed = line.trim()
              if (!trimmed.startsWith('data:')) continue
              const data = trimmed.slice(5).trim()
              if (!data || data === '[DONE]') continue
              let evt
              try { evt = JSON.parse(data) } catch { continue }
              if (evt.error) {
                const error = new Error(String(evt.error))
                error.retryable = /超时|中断/.test(error.message)
                throw error
              }
              if (typeof evt.delta === 'string' && evt.delta) {
                full += evt.delta
                if (full.length > MAX_ANSWER_CHARS) {
                  const error = new Error('服务端答案超出长度上限')
                  error.retryable = false
                  throw error
                }
                yield evt.delta
              }
              const total = Number(evt?.usage?.total_tokens)
              if (Number.isFinite(total) && total >= 0) tokens = Math.floor(total)
            }
          }
        }
      } finally {
        try { reader.cancel() } catch {}
      }
      if (!full.trim()) throw new Error('服务端没有返回有效答案')
      return { answer: full.trim(), tokens }
    }

    const payload = await response.json().catch(() => null)
    const answer = typeof payload?.answer === 'string' ? payload.answer.trim() : ''
    if (!answer) throw new Error('服务端没有返回有效答案')
    if (answer.length > MAX_ANSWER_CHARS) throw new Error('服务端答案超出长度上限')
    const total = Number(payload?.usage?.total_tokens)
    if (Number.isFinite(total) && total >= 0) tokens = Math.floor(total)
    yield answer
    return { answer, tokens }
  } catch (err) {
    if (signal?.aborted) throw abortError()
    if (timedOut || err?.name === 'AbortError') {
      const error = new Error('模型响应超时')
      error.retryable = true
      throw error
    }
    if (err instanceof TypeError) err.retryable = true
    throw err
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', forwardAbort)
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

/**
 * @param {object} options
 * @param {AbortSignal} [options.signal] 传入后可通过 abort() 停止生成
 * @param {string} [options.apiUrl] 覆盖服务端地址（测试用）
 * @returns {AsyncGenerator<string>} 逐段产出的文本
 */
export async function* streamAnswer({
  doc, command, question, lastAnswer, agentConfig, signal, apiUrl = ASSISTANT_API_URL, onMode, onUsage,
}) {
  throwIfAborted(signal)
  const target = (apiUrl || '').trim()

  if (target && agentConfig?.enabled !== false) {
    const key = serverCacheKey({ doc, command, question, lastAnswer, agentConfig })
    const cached = serverAnswerCache.get(key)
    if (cached && cached.expiresAt > Date.now()) {
      serverAnswerCache.delete(key)
      serverAnswerCache.set(key, cached)
      onMode?.('cache')
      onUsage?.(0, 'cached')
      for (const chunk of chunkText(cached.answer, 60, 120)) {
        throwIfAborted(signal)
        yield chunk
        await sleep(8, signal)
      }
      return
    }
    if (cached) serverAnswerCache.delete(key)

    for (let attempt = 0; attempt < 2; attempt++) {
      let emitted = false
      try {
        const stream = requestServerStream({ doc, command, question, lastAnswer, agentConfig, signal, apiUrl: target })
        let result
        while (true) {
          const step = await stream.next()
          if (step.done) { result = step.value; break }
          emitted = true
          yield step.value
        }
        rememberServerAnswer(key, { answer: result.answer, tokens: result.tokens })
        onMode?.('server')
        onUsage?.(result.tokens, result.tokens === null ? 'estimated' : 'reported')
        return
      } catch (err) {
        if (signal?.aborted) throw abortError()
        const retryable = Boolean(err?.retryable) || err?.name === 'AbortError'
        // 已输出部分内容时不再重试或回落，避免回答重复；把中断交给上层保留已生成文本
        if (emitted) throw err
        if (!retryable || attempt === 1) break
      }
    }
  }

  throwIfAborted(signal)
  let full
  if (command === '考点提炼') full = buildKeyPoints(doc)
  else if (command === '习题生成') full = buildExercises(doc)
  else if (command === '章节小结') full = buildKeyPoints(doc, '章节小结')
  else if (command && !question) full = buildKeyPoints(doc, command)
  else full = buildAnswer(doc, question || command || '这份材料的重点', lastAnswer)

  onMode?.('mock')
  onUsage?.(null, 'estimated')
  for (const chunk of chunkText(full)) {
    await sleep(18 + Math.random() * 16, signal)
    yield chunk
  }
}

/* ── 文件解析 ─────────────────────────────────── */

const TEXT_EXT = ['txt', 'md', 'markdown', 'csv', 'json', 'html', 'htm']

function stripHtml(html) {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim()
}

export async function parseFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  if (!TEXT_EXT.includes(ext)) {
    throw new Error(`暂不支持 .${ext || '未知'} 格式，请上传 ${TEXT_EXT.join(' / ')} 文件`)
  }
  if (file.size > 2 * 1024 * 1024) throw new Error('单个文件不能超过 2 MB')
  let text = normalizeText(await file.text())
  if (ext === 'html' || ext === 'htm') text = stripHtml(text)
  text = text.trim()
  if (!text) throw new Error('文件内容为空，换一份再试')
  if (text.length < MIN_DOCUMENT_CHARACTERS) {
    throw new Error(`文件内容太短（${text.length} 字符），至少需要 ${MIN_DOCUMENT_CHARACTERS} 个字符`)
  }
  if (text.length > 400_000) throw new Error('单份材料最多支持 400,000 个字符，请拆分后上传')
  return { name: file.name, size: file.size, ext, text }
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
