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

  const closeList = () => {
    if (listOpen) { out.push('</ul>'); listOpen = false }
  }

  for (const raw of lines) {
    const line = raw.trimEnd()

    if (!line.trim()) { closeList(); continue }

    if (line.startsWith('### ')) {
      closeList(); out.push(`<h5>${inline(escapeHtml(line.slice(4)))}</h5>`); continue
    }
    if (line.startsWith('## ')) {
      closeList(); out.push(`<h4>${inline(escapeHtml(line.slice(3)))}</h4>`); continue
    }
    if (line.startsWith('> ')) {
      closeList()
      out.push(`<div class="quote">${inline(escapeHtml(line.slice(2)))}</div>`)
      continue
    }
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
  return out.join('')
}
