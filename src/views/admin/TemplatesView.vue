<script setup>
import { ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'
import { showToast } from '@/utils/toast'

const store = useSessionStore()

const editing = ref(null)
const form = ref({ name: '', command: '', desc: '', enabled: true })

function startCreate() {
  editing.value = 'new'
  form.value = { name: '', command: '', desc: '', enabled: true }
}

function startEdit(tpl) {
  editing.value = tpl.id
  form.value = { ...tpl }
}

function cancel() {
  editing.value = null
}

function submit() {
  if (!form.value.name.trim() || !form.value.command.trim()) {
    showToast('名称与指令都不能为空', 'error')
    return
  }
  const payload = editing.value === 'new' ? { ...form.value } : { ...form.value, id: editing.value }
  store.saveTemplate(payload)
  showToast(editing.value === 'new' ? '已新增模板' : '已保存修改', 'success')
  editing.value = null
}

function toggle(tpl) {
  store.saveTemplate({ id: tpl.id, enabled: !tpl.enabled })
  showToast(tpl.enabled ? '已停用' : '已启用')
}

function remove(tpl) {
  store.removeTemplate(tpl.id)
  showToast('已删除模板')
}
</script>

<template>
  <div>
    <div class="admin-head" style="display: flex; justify-content: space-between; align-items: flex-end">
      <div>
        <h1>指令模板</h1>
        <p>前台对话页的快捷指令来自这里；停用后前台不再展示</p>
      </div>
      <button class="btn btn-primary btn-sm" @click="startCreate">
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
          <input id="t-name" v-model="form.name" class="input" placeholder="例如：提炼考点" />
        </div>
        <div class="field">
          <label class="label" for="t-cmd">指令内容</label>
          <input id="t-cmd" v-model="form.command" class="input" placeholder="考点提炼" />
        </div>
      </div>
      <div class="field">
        <label class="label" for="t-desc">说明</label>
        <input id="t-desc" v-model="form.desc" class="input" placeholder="一句话说明这条指令做什么" />
      </div>
      <label style="display: flex; align-items: center; gap: 8px; font-size: 13px; margin-bottom: 14px">
        <input v-model="form.enabled" type="checkbox" />
        立即启用
      </label>
      <div style="display: flex; gap: 10px">
        <button class="btn btn-primary" @click="submit">
          <AppIcon name="check" :size="15" />
          保存
        </button>
        <button class="btn btn-secondary" @click="cancel">取消</button>
      </div>
    </section>

    <section class="card" style="overflow: hidden">
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th style="width: 44px">#</th>
              <th>显示名称</th>
              <th>指令内容</th>
              <th>说明</th>
              <th style="width: 90px">状态</th>
              <th style="width: 150px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(t, i) in store.templates" :key="t.id">
              <td class="dim">{{ String(i + 1).padStart(2, '0') }}</td>
              <td style="font-weight: 500">{{ t.name }}</td>
              <td><code style="font-family: var(--font-mono); font-size: 12px">{{ t.command }}</code></td>
              <td class="muted small">{{ t.desc }}</td>
              <td>
                <button class="badge" :class="t.enabled ? 'badge-ok' : 'badge-neutral'" @click="toggle(t)">
                  {{ t.enabled ? '启用' : '停用' }}
                </button>
              </td>
              <td>
                <div style="display: flex; gap: 4px">
                  <button class="btn btn-ghost btn-sm" @click="startEdit(t)">
                    <AppIcon name="edit" :size="14" />
                  </button>
                  <button class="btn btn-ghost btn-sm" @click="remove(t)">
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
