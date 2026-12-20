<script setup>
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'
import { formatClock } from '@/utils/format'

const store = useSessionStore()

const DAY = 86400000

const days = computed(() => {
  const today = new Date().setHours(0, 0, 0, 0)
  return Array.from({ length: 7 }, (_, i) => {
    const start = today - (6 - i) * DAY
    const end = start + DAY
    const calls = store.callLogs.filter((l) => l.at >= start && l.at < end)
    return {
      label: new Date(start).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }),
      count: calls.length,
      tokens: calls.reduce((s, l) => s + (l.tokens || 0), 0),
      isToday: i === 6,
      i,
    }
  })
})

const maxCount = computed(() => Math.max(1, ...days.value.map((d) => d.count)))
const bars = computed(() => days.value.map((d) => {
  const h = d.count > 0 ? Math.max(4, Math.round((d.count / maxCount.value) * 140)) : 0
  return { ...d, h, x: 52 + d.i * 76, cx: 72 + d.i * 76, y: 180 - h }
}))
const maxTokens = computed(() => Math.max(1, ...days.value.map((d) => d.tokens)))

const metrics = computed(() => {
  const today = store.todayCalls
  // 「已停止」是用户主动操作，不算失败
  const ok = today.filter((c) => c.status !== 'error').length
  const avg = today.length ? today.reduce((s, c) => s + (c.latency || 0), 0) / today.length : 0
  return [
    { label: '今日调用', value: today.length, unit: '次', delta: `累计 ${store.callLogs.length} 次`, tone: 'ok' },
    { label: '今日 tokens', value: today.reduce((s, c) => s + (c.tokens || 0), 0).toLocaleString('zh-CN'), unit: '', delta: `总计 ${store.totalTokens.toLocaleString('zh-CN')}`, tone: 'ok' },
    { label: '平均耗时', value: (avg / 1000).toFixed(1), unit: 's', delta: '包含接口请求与前端输出时间', tone: 'neutral' },
    { label: '成功率', value: today.length ? Math.round((ok / today.length) * 100) : 0, unit: '%', delta: `${ok}/${today.length}`, tone: today.length === 0 || ok === today.length ? 'ok' : 'warn' },
  ]
})

const recent = computed(() => store.callLogs.slice(0, 8))
const when = (ts) => formatClock(ts)
const statusLabel = (status) => (status === 'success' ? '成功' : status === 'stopped' ? '已停止' : '失败')
const statusClass = (status) => (status === 'success' ? 'badge-ok' : status === 'stopped' ? 'badge-neutral' : 'badge-danger')
</script>

<template>
  <div>
    <div class="admin-head">
      <h1>额度监控</h1>
      <p>按日统计调用量、token 消耗与成功率，数据来自真实调用记录</p>
    </div>

    <div class="metric-row" style="margin-bottom: 16px">
      <div v-for="m in metrics" :key="m.label" class="metric">
        <div class="metric-label">{{ m.label }}</div>
        <div class="metric-value">
          {{ m.value }}<span class="tiny dim" style="font-weight: 400; margin-left: 3px">{{ m.unit }}</span>
        </div>
        <div class="metric-delta" :class="m.tone === 'ok' ? 'ok-text' : m.tone === 'warn' ? 'warn-text' : 'dim'">
          {{ m.delta }}
        </div>
      </div>
    </div>

    <div style="display: grid; grid-template-columns: 1.6fr 1fr; gap: 16px" class="mon-grid">
      <section class="card card-pad">
        <div class="card-head">
          <h2 class="card-title">近 7 天调用量</h2>
          <span class="tiny dim">单位：次</span>
        </div>

        <svg viewBox="0 0 620 220" width="100%" role="img" aria-label="近七天调用量柱状图" style="overflow: visible">
          <line x1="40" y1="180" x2="600" y2="180" stroke="#E3E9EB" stroke-width="1" />
          <g v-for="d in bars" :key="d.label">
            <rect
              v-if="d.count > 0"
              :x="d.x"
              :y="d.y"
              width="40"
              :height="d.h"
              rx="5"
              :fill="d.isToday ? '#1B4B5A' : '#A9C2C9'"
            />
            <text
              :x="d.cx"
              :y="d.count > 0 ? d.y - 7 : 172"
              text-anchor="middle"
              font-size="11"
              :fill="d.count > 0 ? '#56676F' : '#B3BEC2'"
            >{{ d.count }}</text>
            <text :x="d.cx" y="198" text-anchor="middle" font-size="11" :fill="d.isToday ? '#15252C' : '#8B999F'">{{ d.label }}</text>
          </g>
        </svg>

        <p class="tiny dim" style="margin-top: 6px">深色柱为今天；无数据时柱高为 0，去前台调用一次即可看到变化。</p>
      </section>

      <section class="card card-pad">
        <h2 class="card-title" style="margin-bottom: 14px">消耗构成</h2>
        <div style="display: flex; flex-direction: column; gap: 12px">
          <div v-for="d in days.slice(-3).reverse()" :key="d.label">
            <div style="display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 5px">
              <span class="muted">{{ d.label }}{{ d.isToday ? ' · 今天' : '' }}</span>
              <span>{{ d.tokens.toLocaleString('zh-CN') }} tokens</span>
            </div>
            <div style="height: 6px; border-radius: 3px; background: #EEF2F3; overflow: hidden">
              <div
                style="height: 100%; border-radius: 3px; background: var(--gold)"
                :style="{ width: Math.min(100, (d.tokens / maxTokens) * 100) + '%' }"
              ></div>
            </div>
          </div>
        </div>

        <div class="alert alert-gold" style="margin-top: 18px">
          <AppIcon name="zap" :size="15" />
          <span class="tiny">本地检索按回答长度估算 tokens；服务端代理返回实际 usage.total_tokens 时记录真实用量。平台密钥只保存在服务端。</span>
        </div>
      </section>
    </div>

    <section class="card" style="margin-top: 16px; overflow: hidden">
      <div style="padding: 14px 18px; border-bottom: 1px solid var(--line)">
        <h2 class="card-title">最近调用</h2>
      </div>
      <div v-if="!recent.length" class="empty" style="padding: 36px">
        <p class="tiny">暂无记录</p>
      </div>
      <div v-else class="table-wrap">
        <table class="table">
          <thead>
            <tr><th>时间</th><th>材料</th><th>类型</th><th>tokens</th><th>状态</th></tr>
          </thead>
          <tbody>
            <tr v-for="l in recent" :key="l.id">
              <td class="dim">{{ when(l.at) }}</td>
              <td style="max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ l.docName || '—' }}</td>
              <td>{{ l.type }}</td>
              <td>{{ l.tokens }}</td>
              <td>
                <span class="badge" :class="statusClass(l.status)">{{ statusLabel(l.status) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.ok-text { color: var(--success); }
.warn-text { color: var(--gold-ink); }
@media (max-width: 1100px) {
  .mon-grid { grid-template-columns: 1fr !important; }
}
</style>
