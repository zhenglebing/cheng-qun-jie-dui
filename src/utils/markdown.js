/** 轻量 Markdown 渲染：先转义再替换，避免 XSS */
export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function inline(str) {
  return str
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
}

export function renderMarkdown(md) {
  const lines = String(md || '').split('\n')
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

  for (const raw of lines) {
    const line = raw.trimEnd()

    if (!line.trim()) { closeList(); closeQuote(); continue }

    if (line.startsWith('### ')) {
      closeList(); closeQuote(); out.push(`<h5>${inline(escapeHtml(line.slice(4)))}</h5>`); continue
    }
    if (line.startsWith('## ')) {
      closeList(); closeQuote(); out.push(`<h4>${inline(escapeHtml(line.slice(3)))}</h4>`); continue
    }
    // 模型有时输出「>文字」不带空格，两种都按引用处理，避免行首露出 &gt;
    if (line.startsWith('>')) {
      closeList()
      quote.push(inline(escapeHtml(line.replace(/^>\s?/, ''))))
      continue
    }
    closeQuote()
    if (/^[-*]\s+/.test(line)) {
      if (!listOpen) { out.push('<ul>'); listOpen = true }
      out.push(`<li>${inline(escapeHtml(line.replace(/^[-*]\s+/, '')))}</li>`)
      continue
    }
    if (/^\d+\.\s+/.test(line)) {
      closeList()
      out.push(`<div class="num-line">${inline(escapeHtml(line))}</div>`)
      continue
    }
    closeList()
    out.push(`<p>${inline(escapeHtml(line))}</p>`)
  }
  closeList()
  closeQuote()
  return out.join('')
}
