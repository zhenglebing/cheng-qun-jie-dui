/**
 * AI 服务适配层
 * - 配置了 VITE_COZE_TOKEN 时走真实接口（骨架已留）
 * - 否则走本地模拟：基于上传材料的真实文本做抽取与检索，结果随材料变化，不是固定文案
 * 这样断网、无额度、平台抖动时演示依然完整（对应优化项 S5 的降级方案）
 */

const COZE_TOKEN = import.meta.env.VITE_COZE_TOKEN || ''
const COZE_BOT_ID = import.meta.env.VITE_COZE_BOT_ID || ''
const COZE_ENDPOINT = 'https://api.coze.cn/open_api/v2/chat'

export const isLiveMode = Boolean(COZE_TOKEN && COZE_BOT_ID)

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

function buildAnswer(doc, question) {
  const text = doc.text || ''
  const hits = retrieve(text, question)

  if (!hits.length) {
    return [
      '## 材料中未涉及',
      '',
      `问题「${question}」在《${doc.name}》中没有找到对应内容。`,
      '',
      '按照助教人设约束，这里不做推测。可以换个说法再问，或上传包含该知识点的材料。',
    ].join('\n')
  }

  const lines = hits.map((h) => `> ${h.s.replace(/[。！？；]$/, '')}　—— 材料第 ${h.i + 1} 句`)
  return [
    `## 关于「${question}」`,
    '',
    `在《${doc.name}》中找到 ${hits.length} 处相关表述：`,
    '',
    ...lines,
    '',
    '**归纳**：' + hits.map((h) => h.s.replace(/[。！？；]$/, '')).join('；') + '。',
    '',
    '> 以上内容均来自材料原文，未做外部补充。',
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

/**
 * @returns {AsyncGenerator<string>} 逐段产出的文本
 */
export async function* streamAnswer({ doc, command, question }) {
  let full = ''
  if (command === '考点提炼') full = buildKeyPoints(doc)
  else if (command === '习题生成') full = buildExercises(doc)
  else if (command === '章节小结') full = buildKeyPoints(doc).replace('考点提炼', '章节小结')
  else full = buildAnswer(doc, question || command || '这份材料的重点')

  if (isLiveMode) {
    // 真实接口：扣子 v2 chat（流式）。此处仅保留接入点，失败时由调用方降级到本地。
    try {
      const res = await fetch(COZE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${COZE_TOKEN}` },
        body: JSON.stringify({
          bot_id: COZE_BOT_ID,
          user: 'review-ai-web',
          query: `${command || ''}\n${question || ''}\n\n材料：${(doc.text || '').slice(0, 3000)}`,
          stream: true,
        }),
      })
      if (res.ok && res.body) {
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          const piece = decoder.decode(value, { stream: true })
          const m = piece.match(/"content":"([\s\S]*?)"/)
          if (m) yield m[1].replace(/\\n/g, '\n')
        }
        return
      }
    } catch {
      // 落到本地模拟
    }
  }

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
  const text = await file.text()
  if (!text.trim()) throw new Error('文件内容为空，换一份再试')
  return { name: file.name, size: file.size, ext, text }
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
