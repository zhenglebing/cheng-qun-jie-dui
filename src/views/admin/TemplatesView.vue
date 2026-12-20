<script setup>
import { ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'
import { showToast } from '@/utils/toast'
import { confirmDialog } from '@/utils/dialog'

const store = useSessionStore()

const editing = ref(null)
const form = ref({ name: '', command: '', desc: '', enabled: true })

function startCreate() {
  editing.value = 'new'
  form.value = { name: '', command: '', desc: '', enabled: true }
}

function startEdit(tpl) {
  editing.value = tpl.id
  form.value = { name: tpl.name, command: tpl.command, desc: tpl.desc, enabled: tpl.enabled }
}

function cancel() {
  editing.value = null
}

function submit() {
  const name = form.value.name.trim()
  const command = form.value.command.trim()
  if (!name || !command) {
    showToast('名称与指令都不能为空', 'error')
    return
  }
  const duplicate = store.templates.some((t) => t.command === command && t.id !== editing.value)
  if (duplicate) {
    showToast('已有相同指令内容的模板', 'error')
    return
  }
  const payload = {
    name,
    command,
    desc: form.value.desc.trim(),
    enabled: Boolean(form.value.enabled),
  }
  if (editing.value === 'new') {
    store.saveTemplate(payload)
    showToast('已新增模板', 'success')
  } else {
    store.saveTemplate({ ...payload, id: editing.value })
    showToast('已保存修改', 'success')
  }
  editing.value = null
}

function toggle(tpl) {
  const wasEnabled = tpl.enabled
  store.saveTemplate({ id: tpl.id, enabled: !wasEnabled })
  showToast(wasEnabled ? '已停用，前台不再展示' : '已启用，前台恢复展示')
}

async function remove(tpl) {
  const ok = await confirmDialog({
    title: '删除这条指令模板？',
    message: `「${tpl.name}」会从模板列表移除，前台对话页将不再显示这个快捷入口。`,
    confirmText: '删除',
    danger: true,
  })
  if (!ok) return
  const wasEditing = editing.value === tpl.id
  store.removeTemplate(tpl.id)
  if (wasEditing) editing.value = null
  showToast('已删除模板')
}
</script>

<template>
  <div>
    <div class="admin-head" style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1>指令模板</h1>
        <p>前台对话页的快捷指令来自这里；停用后前台不再展示</p>
      </div>
      <button class="btn btn-primary btn-sm" type="button" @click="startCreate">
        <AppIcon name="plus" :size="14" />
        新增模板
      </button>
    </div>

    <section v-if="editing" class="card card-pad" style="margin-bottom: 16px">
      <h2 class="card-title" style="margin-bottom: 14px">
        {{ editing === 'new' ? '新增模板' : '编辑模板' }}
      </h2>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px" class="tpl-grid">
        <div class="field">
          <label class="label" for="t-name">显示名称</label>
          <input id="t-name" v-model="form.name" class="input" maxlength="30" placeholder="例如：提炼考点" />
        </div>
        <div class="field">
          <label class="label" for="t-cmd">指令内容</label>
          <input id="t-cmd" v-model="form.command" class="input" maxlength="60" placeholder="考点提炼" />
          <span class="hint">内置指令（考点提炼 / 习题生成 / 章节小结）会走对应模板；其它内容按自由提问处理。</span>
        </div>
      </div>
      <div class="field">
        <label class="label" for="t-desc">说明</label>
        <input id="t-desc" v-model="form.desc" class="input" maxlength="120" placeholder="一句话说明这条指令做什么" />
      </div>
      <label class="check-row" style="margin-bottom: 14px">
        <input v-model="form.enabled" type="checkbox" />
        立即启用
      </label>
      <div style="display: flex; gap: 10px">
        <button class="btn btn-primary" type="button" @click="submit">
          <AppIcon name="check" :size="15" />
          保存
        </button>
        <button class="btn btn-secondary" type="button" @click="cancel">取消</button>
      </div>
    </section>

    <section class="card" style="overflow: hidden">
      <div v-if="!store.templates.length" class="empty">
        <AppIcon name="list" :size="24" />
        <p class="empty-title">还没有指令模板</p>
        <p class="tiny">点右上角「新增模板」创建第一条</p>
      </div>
      <div v-else class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th style="width: 44px">#</th>
              <th>显示名称</th>
              <th>指令内容</th>
              <th>说明</th>
              <th style="width: 96px">状态</th>
              <th style="width: 130px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(t, i) in store.templates" :key="t.id">
              <td class="dim">{{ String(i + 1).padStart(2, '0') }}</td>
              <td style="font-weight: 550">{{ t.name }}</td>
              <td><code style="font-family: var(--font-mono); font-size: 12px; background: #EEF3F4; padding: 1px 5px; border-radius: 4px">{{ t.command }}</code></td>
              <td class="muted small">{{ t.desc || '—' }}</td>
              <td>
                <button
                  class="badge"
                  :class="t.enabled ? 'badge-ok' : 'badge-neutral'"
                  type="button"
                  :title="t.enabled ? '点击停用' : '点击启用'"
                  @click="toggle(t)"
                >{{ t.enabled ? '启用' : '停用' }}</button>
              </td>
              <td>
                <div style="display: flex; gap: 2px">
                  <button class="icon-btn" type="button" title="编辑模板" aria-label="编辑模板" @click="startEdit(t)">
                    <AppIcon name="edit" :size="14" />
                  </button>
                  <button class="icon-btn" type="button" title="删除模板" aria-label="删除模板" @click="remove(t)">
                    <AppIcon name="trash" :size="14" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <p class="tiny dim" style="margin-top: 12px">
      前台会根据启用状态过滤，停用的模板不出现在对话页的快捷指令区。
    </p>
  </div>
</template>

<style scoped>
@media (max-width: 700px) {
  .tpl-grid { grid-template-columns: 1fr !important; }
}
</style>
