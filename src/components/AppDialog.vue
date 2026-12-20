<script setup>
import { ref, watch, nextTick } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { dialogState, settleDialog } from '@/utils/dialog'

const cancelBtn = ref(null)
const confirmBtn = ref(null)

watch(() => dialogState.open, async (open) => {
  if (!open) return
  await nextTick()
  // 默认聚焦「取消」，危险操作不会因为顺手回车被误触发
  cancelBtn.value?.focus()
})

function onKeydown(e) {
  if (e.key === 'Escape') {
    e.preventDefault()
    settleDialog(false)
    return
  }
  if (e.key !== 'Tab') return
  const first = cancelBtn.value
  const last = confirmBtn.value
  if (!first || !last) return
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  else if (document.activeElement !== first && document.activeElement !== last) { e.preventDefault(); first.focus() }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="dialog">
      <div v-if="dialogState.open" class="dialog-mask" role="presentation" @mousedown.self="settleDialog(false)" @keydown="onKeydown">
        <div class="dialog-card" role="alertdialog" aria-modal="true" :aria-label="dialogState.title">
          <div class="dialog-icon" :class="{ 'is-danger': dialogState.danger }">
            <AppIcon :name="dialogState.danger ? 'trash' : 'alert'" :size="19" />
          </div>
          <h3 class="dialog-title">{{ dialogState.title }}</h3>
          <p v-if="dialogState.message" class="dialog-msg">{{ dialogState.message }}</p>
          <div class="dialog-actions">
            <button ref="cancelBtn" type="button" class="btn btn-secondary" @click="settleDialog(false)">
              {{ dialogState.cancelText }}
            </button>
            <button
              ref="confirmBtn"
              type="button"
              class="btn"
              :class="dialogState.danger ? 'btn-danger' : 'btn-primary'"
              @click="settleDialog(true)"
            >
              {{ dialogState.confirmText }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.dialog-mask {
  position: fixed; inset: 0; z-index: 300;
  display: grid; place-items: center; padding: 20px;
  background: rgba(14, 28, 34, .38);
  backdrop-filter: blur(2px);
}
.dialog-card {
  width: 100%; max-width: 360px;
  background: #fff; border-radius: 16px;
  padding: 22px 22px 18px;
  box-shadow: 0 20px 50px rgba(14, 28, 34, .22);
  text-align: center;
}
.dialog-icon {
  width: 42px; height: 42px; margin: 0 auto 12px;
  border-radius: 50%; display: grid; place-items: center;
  background: var(--primary-soft); color: var(--primary);
}
.dialog-icon.is-danger { background: var(--danger-soft); color: var(--danger); }
.dialog-title { font-size: 15.5px; font-weight: 600; color: var(--ink); }
.dialog-msg { margin-top: 8px; font-size: 13px; line-height: 1.65; color: var(--ink-2); white-space: pre-line; }
.dialog-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 18px; }
.dialog-enter-active, .dialog-leave-active { transition: opacity .18s ease; }
.dialog-enter-active .dialog-card, .dialog-leave-active .dialog-card { transition: transform .18s ease, opacity .18s ease; }
.dialog-enter-from, .dialog-leave-to { opacity: 0; }
.dialog-enter-from .dialog-card, .dialog-leave-to .dialog-card { transform: translateY(8px) scale(.97); opacity: 0; }
</style>
