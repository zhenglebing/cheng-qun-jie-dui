import { describe, it, expect } from 'vitest'
import { escapeHtml, renderMarkdown } from './markdown'

describe('markdown 渲染', () => {
  it('转义 HTML，阻断脚本与事件属性注入', () => {
    const html = renderMarkdown('<img src=x onerror="alert(1)">\n\n<script>alert(2)</script>')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<script')
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;')
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
  })

  it('识别各级标题、分隔线与合并引用块', () => {
    const html = renderMarkdown('# 一级\n## 二级\n### 三级\n#### 四级\n\n> 第一行\n> 第二行\n\n---')
    expect(html).toContain('<h4>一级</h4>')
    expect(html).toContain('<h4>二级</h4>')
    expect(html).toContain('<h5>三级</h5>')
    expect(html).toContain('<h6>四级</h6>')
    expect(html).toContain('<div class="quote">第一行<br>第二行</div>')
    expect(html).toContain('<hr>')
  })

  it('支持无空格的引用行、无序列表与有序列表', () => {
    const html = renderMarkdown('- 条目一\n- 条目二\n\n1. **定义**　内容\n>引用不带空格')
    expect(html).toContain('<ul><li>条目一</li><li>条目二</li></ul>')
    expect(html).toContain('<div class="num-line">1. <strong>定义</strong>　内容</div>')
    expect(html).toContain('<div class="quote">引用不带空格</div>')
  })

  it('行内代码优先于加粗，代码里的星号不会被解析', () => {
    const html = renderMarkdown('这是 `**不是加粗**` 和 **真正加粗**')
    expect(html).toContain('<code>**不是加粗**</code>')
    expect(html).toContain('<strong>真正加粗</strong>')
    expect(html).not.toContain('<code><strong>')
  })

  it('链接只放行 http(s) 与 mailto，并带安全属性', () => {
    const ok = renderMarkdown('看 [文档](https://example.com/a?b=1&c=2)')
    expect(ok).toContain('<a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">文档</a>')
    const bad = renderMarkdown('[点我](javascript:alert(1))')
    expect(bad).not.toContain('<a ')
    expect(bad).toContain('[点我](javascript:alert(1))')
  })

  it('渲染 GFM 表格并保留对齐', () => {
    const html = renderMarkdown('| 概念 | 说明 |\n| --- | :---: |\n| 版本控制 | 记录历史变更 |\n| 基线 | 正式评审后的配置项 |')
    expect(html).toContain('<table class="md-table">')
    expect(html).toContain('<th>概念</th>')
    expect(html).toContain('<th style="text-align:center">说明</th>')
    expect(html).toContain('<td>版本控制</td>')
    expect(html).toContain('<td style="text-align:center">正式评审后的配置项</td>')
  })

  it('不是表格的竖线文本仍按普通段落输出', () => {
    const html = renderMarkdown('A | B 只是普通文本\n下一行没有分隔线')
    expect(html).not.toContain('<table')
    expect(html).toContain('<p>A | B 只是普通文本</p>')
  })
})
