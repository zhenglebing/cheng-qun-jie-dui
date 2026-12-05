<script setup>
import AppIcon from '@/components/AppIcon.vue'
</script>

<template>
  <main class="page page-narrow">
    <div class="card">
      <div class="empty">
        <AppIcon name="alert" :size="26" />
        <p class="empty-title">页面不存在</p>
        <p class="tiny">地址可能拼错了，回首页重新开始</p>
        <RouterLink class="btn btn-primary btn-sm" to="/" style="margin-top: 8px">回到首页</RouterLink>
      </div>
    </div>
  </main>
</template>
