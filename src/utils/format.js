const pad = (n) => String(n).padStart(2, '0')

const isSameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** HH:mm */
export function formatClock(ts) {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 列表里的紧凑时间：今天显示 HH:mm，昨天显示「昨天」，更早显示日期 */
export function formatSmartTime(ts, now = Date.now()) {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const today = new Date(now)
  if (isSameDay(d, today)) return formatClock(ts)
  const yesterday = new Date(now - 86400_000)
  if (isSameDay(d, yesterday)) return '昨天'
  if (d.getFullYear() === today.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

/** 完整一点的时间：MM-DD HH:mm，跨年带上年份 */
export function formatDateTime(ts, now = Date.now()) {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  const date = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${formatClock(ts)}`
  return sameYear ? date : `${d.getFullYear()}-${date}`
}

/** 一轮问答 = 一条用户消息 + 一条助手消息；空会话是 0 轮 */
export function roundCount(conv) {
  const n = conv?.messages?.length || 0
  return Math.ceil(n / 2)
}

export function roundLabel(conv) {
  const n = roundCount(conv)
  return n > 0 ? `${n} 轮` : '暂无消息'
}

/** 会话列表摘要：取最后一条有内容的回复，去掉 Markdown 记号和引用出处 */
export function snippetOf(conv, max = 70) {
  const messages = conv?.messages || []
  for (let i = messages.length - 1; i >= 0; i--) {
    const raw = messages[i]?.text || ''
    const text = raw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/^#{1,6}\s/.test(l))
      .map((l) => l.replace(/^>\s?/, '').replace(/^(?:[-*+]|\d+[.、)])\s+/, ''))
      .join(' ')
      .replace(/\*\*|__|`/g, '')
      .replace(/\s*——\s*材料第\s*\d+\s*句/g, '')
      .replace(/^>\s?/, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (text) return text.length > max ? `${text.slice(0, max)}…` : text
  }
  return '暂无内容'
}
