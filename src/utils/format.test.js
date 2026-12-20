import { describe, it, expect } from 'vitest'
import { formatClock, formatSmartTime, formatDateTime, roundCount, roundLabel, snippetOf } from './format'

const at = (y, m, d, h, min) => new Date(y, m - 1, d, h, min).getTime()

describe('时间与会话摘要工具', () => {
  const now = at(2026, 12, 20, 15, 30)

  it('formatClock 输出两位时分', () => {
    expect(formatClock(at(2026, 12, 20, 9, 5))).toBe('09:05')
    expect(formatClock('bad')).toBe('')
  })

  it('formatSmartTime 按今天 / 昨天 / 更早分级显示', () => {
    expect(formatSmartTime(at(2026, 12, 20, 13, 5), now)).toBe('13:05')
    expect(formatSmartTime(at(2026, 12, 19, 23, 59), now)).toBe('昨天')
    expect(formatSmartTime(at(2026, 12, 1, 8, 0), now)).toBe('12月1日')
    expect(formatSmartTime(at(2025, 12, 1, 8, 0), now)).toBe('2025年12月1日')
  })

  it('formatDateTime 当年省略年份，跨年补上年份', () => {
    expect(formatDateTime(at(2026, 12, 20, 9, 5), now)).toBe('12-20 09:05')
    expect(formatDateTime(at(2025, 1, 2, 9, 5), now)).toBe('2025-01-02 09:05')
  })

  it('轮次按一问一答计，空会话是 0 轮', () => {
    expect(roundCount({ messages: [] })).toBe(0)
    expect(roundLabel({ messages: [] })).toBe('暂无消息')
    expect(roundCount({ messages: [{ role: 'user' }] })).toBe(1)
    expect(roundLabel({ messages: [{ role: 'user' }, { role: 'assistant' }] })).toBe('1 轮')
    expect(roundLabel({ messages: new Array(4).fill({}) })).toBe('2 轮')
    expect(roundLabel(null)).toBe('暂无消息')
  })

  it('snippetOf 去掉 Markdown 记号与出处后缀，取最后一条有内容的回复', () => {
    const conv = {
      messages: [
        { role: 'user', text: '问题' },
        { role: 'assistant', text: '## 结论\n\n**版本控制**用于记录文件的历史变更。\n> 原句　—— 材料第 3 句' },
        { role: 'assistant', text: '' },
      ],
    }
    const s = snippetOf(conv, 40)
    expect(s).not.toContain('#')
    expect(s).not.toContain('**')
    expect(s).not.toContain('材料第')
    expect(s).toContain('版本控制用于记录文件的历史变更')
    expect(snippetOf({ messages: [] })).toBe('暂无内容')
    expect(snippetOf({ messages: [{ text: '很长的内容'.repeat(20) }] }, 10).endsWith('…')).toBe(true)
  })
})
