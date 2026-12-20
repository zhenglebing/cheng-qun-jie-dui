import { describe, it, expect, beforeEach } from 'vitest'
import { dialogState, confirmDialog, settleDialog } from '../../src/utils/dialog'

beforeEach(() => {
  dialogState.open = false
  dialogState.resolve = null
  dialogState.title = ''
  dialogState.message = ''
})

describe('应用内确认框', () => {
  it('打开确认框后按用户选择解析 Promise', async () => {
    const promise = confirmDialog({ title: '删除材料', message: '不可恢复', confirmText: '删除', danger: true })
    expect(dialogState).toMatchObject({
      open: true, title: '删除材料', message: '不可恢复', confirmText: '删除', danger: true,
    })
    expect(dialogState.resolve).toBeTypeOf('function')

    settleDialog(true)
    await expect(promise).resolves.toBe(true)
    expect(dialogState.open).toBe(false)
    expect(dialogState.resolve).toBeNull()
  })

  it('取消时解析 false，默认文案为确定/取消', async () => {
    const promise = confirmDialog()
    expect(dialogState.title).toBe('请确认')
    expect(dialogState.confirmText).toBe('确定')
    expect(dialogState.cancelText).toBe('取消')
    expect(dialogState.danger).toBe(false)

    settleDialog(false)
    await expect(promise).resolves.toBe(false)
  })

  it('重复打开时先关闭旧确认框并让旧 Promise 解析 false', async () => {
    const first = confirmDialog({ title: '第一个' })
    const second = confirmDialog({ title: '第二个' })

    await expect(first).resolves.toBe(false)
    expect(dialogState.title).toBe('第二个')
    expect(dialogState.open).toBe(true)

    settleDialog(true)
    await expect(second).resolves.toBe(true)
    expect(dialogState.open).toBe(false)
  })

  it('没有待处理确认框时 settleDialog 不改变状态', () => {
    settleDialog(true)
    expect(dialogState.open).toBe(false)
    expect(dialogState.resolve).toBeNull()
  })
})
