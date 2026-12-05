import { reactive } from 'vue'

export const toastState = reactive({ items: [] })

let seq = 0

export function showToast(message, type = 'info', duration = 2200) {
  const id = ++seq
  toastState.items.push({ id, message, type })
  setTimeout(() => {
    const idx = toastState.items.findIndex((t) => t.id === id)
    if (idx >= 0) toastState.items.splice(idx, 1)
  }, duration)
}
