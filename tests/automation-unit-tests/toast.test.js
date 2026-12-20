import { describe, it, expect, afterEach, vi } from 'vitest'
import { toastState, showToast } from '../../src/utils/toast'

afterEach(() => {
  vi.useRealTimers()
  toastState.items.splice(0)
})

describe('全局通知', () => {
  it('默认使用 info 类型，到期后按 id 移除', () => {
    vi.useFakeTimers()
    showToast('已保存')
    expect(toastState.items).toHaveLength(1)
    expect(toastState.items[0]).toMatchObject({ message: '已保存', type: 'info' })
    expect(toastState.items[0].id).toBeGreaterThan(0)

    vi.advanceTimersByTime(2199)
    expect(toastState.items).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(toastState.items).toHaveLength(0)
  })

  it('多条通知拥有独立生命周期，移除一条不影响另一条', () => {
    vi.useFakeTimers()
    showToast('错误', 'error', 1000)
    const firstId = toastState.items[0].id
    showToast('成功', 'success', 2000)
    const secondId = toastState.items[1].id

    expect(firstId).not.toBe(secondId)
    expect(toastState.items.map((t) => t.type)).toEqual(['error', 'success'])

    vi.advanceTimersByTime(1000)
    expect(toastState.items.map((t) => t.id)).toEqual([secondId])
    vi.advanceTimersByTime(1000)
    expect(toastState.items).toEqual([])
  })
})
