<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'
import { formatDateTime, roundLabel } from '@/utils/format'

const store = useSessionStore()
const router = useRouter()
const tab = ref('logs')

const logs = computed(() => store.callLogs.slice(0, 50))
const convs = computed(() => store.conversations.slice().sort((a, b) => b.updatedAt - a.updatedAt))

const when = (ts) => formatDateTime(ts)
const ms = (v) => `${(Math.max(0, Number(v) || 0) / 1000).toFixed(1)}s`
const modeLabel = (mode) => (mode === 'server' ? '服务端代理' : mode === 'cache' ? '缓存命中' : '本地检索')
const statusLabel = (status) => (status === 'success' ? '成功' : status === 'stopped' ? '已停止' : '失败')
const statusClass = (status) => (status === 'success' ? 'badge-ok' : status === 'stopped' ? 'badge-neutral' : 'badge-danger')

function openConv(c) {
  router.push({ name: 'chat', params: { docId: c.docId }, query: { c: c.id } })
}
</script>

<template>
  <div>
    <div class="admin-head">
      <h1>会话记录</h1>
      <p>查看每次调用与产生的对话，用于排查异常与统计使用量</p>
    </div>

    <div class="tabs">
      <button class="tab" :class="{ active: tab === 'logs' }" type="button" @click="tab = 'logs'">
        调用日志 <span class="tab-count">{{ logs.length }}</span>
      </button>
      <button class="tab" :class="{ active: tab === 'convs' }" type="button" @click="tab = 'convs'">
        对话列表 <span class="tab-count">{{ convs.length }}</span>
      </button>
    </div>

    <section v-if="tab === 'logs'" class="card" style="overflow: hidden">
      <div v-if="!logs.length" class="empty">
        <AppIcon name="activity" :size="24" />
        <p class="empty-title">还没有调用记录</p>
        <p class="tiny">去前台问一次，这里就会出现数据</p>
      </div>
      <div v-else class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>时间</th>
              <th>材料</th>
              <th>类型</th>
              <th>输入</th>
              <th>tokens（代理可返回实际值）</th>
              <th>耗时</th>
              <th>来源</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="l in logs" :key="l.id">
              <td class="dim" style="white-space: nowrap">{{ when(l.at) }}</td>
              <td style="max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ l.docName || '—' }}</td>
              <td>{{ l.type }}</td>
              <td class="dim">{{ l.chars }} 字</td>
              <td>{{ l.tokens }}</td>
              <td class="dim">{{ ms(l.latency) }}</td>
              <td>
                <span class="badge badge-neutral">{{ modeLabel(l.mode) }}</span>
              </td>
              <td>
                <span class="badge" :class="statusClass(l.status)">{{ statusLabel(l.status) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-else class="card" style="overflow: hidden">
      <div v-if="!convs.length" class="empty">
        <AppIcon name="users" :size="24" />
        <p class="empty-title">还没有对话</p>
        <p class="tiny">前台产生对话后自动出现在这里</p>
      </div>
      <div v-else class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>标题</th>
              <th>材料</th>
              <th>轮次</th>
              <th>更新时间</th>
              <th style="width: 90px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in convs" :key="c.id">
              <td style="font-weight: 550; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ c.title }}</td>
              <td class="muted">{{ c.docName }}</td>
              <td>{{ roundLabel(c) }}</td>
              <td class="dim" style="white-space: nowrap">{{ when(c.updatedAt) }}</td>
              <td>
                <button class="btn btn-secondary btn-sm" type="button" @click="openConv(c)">查看</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.tabs { display: flex; gap: 6px; margin-bottom: 14px; }
.tab {
  padding: 7px 14px; border-radius: 9px; font-size: 13px; color: var(--ink-2);
  border: 1px solid transparent; transition: background .15s, border-color .15s;
}
.tab:hover { background: #fff; }
.tab.active { background: #fff; border-color: var(--line); color: var(--primary); font-weight: 550; box-shadow: var(--shadow); }
.tab-count {
  display: inline-block; margin-left: 4px; padding: 0 6px;
  border-radius: 999px; background: var(--primary-soft); font-size: 11px;
}
</style>
