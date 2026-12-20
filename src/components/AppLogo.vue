<script setup>
// 品牌标识：圆角方形 + 打开的书页 + 右上角金色星芒
// 全部内联 SVG，不依赖外部资源；同一份图形也用于 favicon / PWA 图标
defineProps({
  size: { type: [Number, String], default: 32 },
})
</script>

<template>
  <svg
    class="app-logo"
    :width="size"
    :height="size"
    viewBox="0 0 64 64"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <linearGradient id="ra-logo-grad" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#2E7C91" />
        <stop offset="1" stop-color="#1B4B5A" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#ra-logo-grad)" />
    <path d="M17 2h24c9 0 15 5 19 13-8 5-22 9-46 9-6 0-10-1-12-2V17C2 8 8 2 20 2z" fill="#fff" opacity=".07" />
    <path d="M7.5 20.5c7.5-3.2 15.5-2.8 23 1.2v24.8c-7.5-3.6-15.5-3.8-23-.8V20.5z" fill="#fff" />
    <path d="M56.5 20.5c-7.5-3.2-15.5-2.8-23 1.2v24.8c7.5-3.6 15.5-3.8 23-.8V20.5z" fill="#fff" opacity=".92" />
    <path d="M15.5 28.5c3-.6 6-.3 9 .9M15.5 33.5c3-.6 6-.3 9 .9M15.5 38.5c3-.6 6-.3 9 .9" fill="none" stroke="#1B4B5A" stroke-width="2.2" stroke-linecap="round" opacity=".5" />
    <path d="M48.5 28.5c-3-.6-6-.3-9 .9M48.5 33.5c-3-.6-6-.3-9 .9" fill="none" stroke="#1B4B5A" stroke-width="2.2" stroke-linecap="round" opacity=".38" />
    <path d="M48.5 5.5L50.2 10l4.5 1.7-4.5 1.7-1.7 4.5-1.7-4.5L42.3 11.7 46.8 10z" fill="#F4C15D" />
  </svg>
</template>

<style scoped>
.app-logo {
  display: block;
  flex-shrink: 0;
}
</style>
