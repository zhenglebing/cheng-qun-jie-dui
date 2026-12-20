/** 轻量 Markdown 渲染：先转义再替换，避免 XSS */
export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const CODE_SPAN = /`([^`\n]+)`/g
const LINK = /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g

/**
 * 行内格式：先把 `代码` 抽出来占位，再处理链接与加粗，最后放回代码，
 * 避免代码里的 `**` 或链接被误解析（输入已做过 HTML 转义）。
 */
function inline(escaped) {
  const codes = []
  let out = escaped.replace(CODE_SPAN, (_, code) => {
    codes.push(`<code>${code}</code>`)
    return `\uE000${codes.length - 1}\uE001`
  })
  out = out
    .replace(LINK, (_, text, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`)
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
  return out.replace(/\uE000(\d+)\uE001/g, (_, i) => codes[Number(i)] || '')
}

function splitRow(line) {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  return s.split('|').map((c) => c.trim())
}

const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/
const HR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/
const UL_ITEM = /^[-*+]\s+(.*)$/
const OL_ITEM = /^\d+[.、)]\s+(.*)$/

function renderTable(header, aligns, rows) {
  const cell = (tag, text, idx) => {
    const align = aligns[idx]
    const style = align ? ` style="text-align:${align}"` : ''
    return `<${tag}${style}>${inline(escapeHtml(text))}</${tag}>`
  }
  const head = `<thead><tr>${header.map((h, i) => cell('th', h, i)).join('')}</tr></thead>`
  const body = rows.length
    ? `<tbody>${rows.map((r) => `<tr>${header.map((_, i) => cell('td', r[i] || '', i)).join('')}</tr>`).join('')}</tbody>`
    : ''
  return `<div class="table-wrap"><table class="md-table">${head}${body}</table></div>`
}

export function renderMarkdown(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n')
  const out = []
  let listOpen = false
  let quote = []

  const closeList = () => {
    if (listOpen) { out.push('</ul>'); listOpen = false }
  }
  // 连续的引用行合并为一个块，避免同一段上下文被拆成多个散框
  const closeQuote = () => {
    if (quote.length) {
      out.push(`<div class="quote">${quote.join('<br>')}</div>`)
      quote = []
    }
  }
  const closeAll = () => { closeList(); closeQuote() }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd()

    if (!line.trim()) { closeAll(); continue }

    // 表格：表头行 + 分隔行（|---|:--:|）+ 若干数据行
    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      const header = splitRow(line)
      if (header.length >= 2) {
        closeAll()
        const aligns = splitRow(lines[i + 1]).map((c) => {
          const left = c.startsWith(':')
          const right = c.endsWith(':')
          if (left && right) return 'center'
          if (right) return 'right'
          return left ? 'left' : ''
        })
        const rows = []
        let j = i + 2
        while (j < lines.length && lines[j].trim() && lines[j].includes('|')) {
          rows.push(splitRow(lines[j]))
          j++
        }
        out.push(renderTable(header, aligns, rows))
        i = j - 1
        continue
      }
    }

    if (HR.test(line)) {
      closeAll()
      out.push('<hr>')
      continue
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/)
    if (heading) {
      closeAll()
      const level = heading[1].length
      const tag = level <= 2 ? 'h4' : level === 3 ? 'h5' : 'h6'
      out.push(`<${tag}>${inline(escapeHtml(heading[2]))}</${tag}>`)
      continue
    }

    // 模型有时输出「>文字」不带空格，两种都按引用处理，避免行首露出 &gt;
    if (line.startsWith('>')) {
      closeList()
      quote.push(inline(escapeHtml(line.replace(/^>\s?/, ''))))
      continue
    }
    closeQuote()

    const ul = line.match(UL_ITEM)
    if (ul) {
      if (!listOpen) { out.push('<ul>'); listOpen = true }
      out.push(`<li>${inline(escapeHtml(ul[1]))}</li>`)
      continue
    }
    if (OL_ITEM.test(line)) {
      closeList()
      out.push(`<div class="num-line">${inline(escapeHtml(line))}</div>`)
      continue
    }

    closeList()
    out.push(`<p>${inline(escapeHtml(line))}</p>`)
  }
  closeAll()
  return out.join('')
}
