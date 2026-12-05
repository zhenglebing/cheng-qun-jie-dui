<script setup>
import { toastState } from '@/utils/toast'
</script>

<template>
  <div class="toast-host" role="status" aria-live="polite">
    <TransitionGroup name="toast">
      <div v-for="t in toastState.items" :key="t.id" class="toast-item" :class="`is-${t.type}`">
        {{ t.message }}
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toast-host {
  position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%);
  z-index: 200; display: flex; flex-direction: column; gap: 8px;
  pointer-events: none;
}
.toast-item {
  padding: 9px 18px; border-radius: 8px; font-size: 13px;
  background: #16262E; color: #fff; box-shadow: 0 6px 20px rgba(0, 0, 0, .18);
  max-width: 80vw;
}
.toast-item.is-success { background: #2E7D5B; }
.toast-item.is-error { background: #C0392B; }
.toast-enter-active, .toast-leave-active { transition: opacity .2s, transform .2s; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateY(8px); }
</style>
