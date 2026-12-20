import { reactive } from 'vue'

export const dialogState = reactive({
  open: false,
  title: '',
  message: '',
  confirmText: '确定',
  cancelText: '取消',
  danger: false,
  resolve: null,
})

/**
 * 应用内确认框，替代浏览器原生 confirm（样式统一、可键盘操作）。
 * @returns {Promise<boolean>}
 */
export function confirmDialog({
  title = '请确认', message = '', confirmText = '确定', cancelText = '取消', danger = false,
} = {}) {
  if (dialogState.resolve) dialogState.resolve(false)
  return new Promise((resolve) => {
    Object.assign(dialogState, { open: true, title, message, confirmText, cancelText, danger, resolve })
  })
}

export function settleDialog(ok) {
  const resolve = dialogState.resolve
  dialogState.open = false
  dialogState.resolve = null
  if (resolve) resolve(Boolean(ok))
}
