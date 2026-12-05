<script setup>
import { ref, computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'
import { showToast } from '@/utils/toast'
import { hasServerProxy } from '@/services/api'

const store = useSessionStore()

const form = ref({ ...store.agentConfig })
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(store.agentConfig))

function save() {
  if (!form.value.persona.trim()) { showToast('人设不能为空', 'error'); return }
  store.saveAgentConfig({ ...form.value, temperature: Number(form.value.temperature), maxTokens: Number(form.value.maxTokens) })
  showToast('配置已保存', 'success')
}

function reset() {
  form.value = { ...store.agentConfig }
}
</script>

<template>
  <div>
    <div class="admin-head">
      <h1>智能体配置</h1>
      <p>人设与指令约束决定回答风格；修改后对新建会话生效</p>
    </div>

    <div class="alert alert-info" style="margin-bottom: 16px">
      <AppIcon name="shield" :size="16" />
      <span>
        当前回答来源：<strong>{{ hasServerProxy ? '服务端代理已配置' : '本地模拟' }}</strong>。
        模型密钥只应保存在服务端；配置代理前，应用只在本机按材料内容生成模拟回答。
      </span>
    </div>

    <div style="display: grid; grid-template-columns: 1.4fr 1fr; gap: 16px" class="cfg-grid">
      <section class="card card-pad">
        <div class="card-head">
          <h2 class="card-title">人设与约束</h2>
          <span class="badge" :class="store.agentConfig.enabled ? 'badge-ok' : 'badge-neutral'">
            {{ store.agentConfig.enabled ? '已启用' : '已停用' }}
          </span>
        </div>

        <div class="field">
          <label class="label" for="persona">人设（System Prompt）</label>
          <textarea id="persona" v-model="form.persona" class="textarea"></textarea>
          <span class="hint">本地模拟不调用模型；服务端代理会收到此配置，并自行应用人设与约束。</span>
        </div>

        <div class="field">
          <label class="label" for="rules">指令约束</label>
          <textarea id="rules" v-model="form.rules" class="textarea" style="min-height: 140px"></textarea>
          <span class="hint">一行一条。用于限制编造、强制引用材料原文。</span>
        </div>

        <label class="check-row" style="display: flex; align-items: center; gap: 8px; margin-bottom: 16px; font-size: 13px">
          <input v-model="form.enabled" type="checkbox" />
          启用当前智能体
        </label>

        <div style="display: flex; gap: 10px">
          <button class="btn btn-primary" @click="save">
            <AppIcon name="check" :size="15" />
            保存配置
          </button>
          <button class="btn btn-secondary" :disabled="!dirty" @click="reset">撤销修改</button>
        </div>
      </section>

      <section class="card card-pad">
        <h2 class="card-title" style="margin-bottom: 16px">生成参数</h2>

        <div class="field">
          <label class="label" for="model">模型</label>
          <select id="model" v-model="form.model" class="select">
            <option value="mock-review-1">mock-review-1（本地模拟）</option>
            <option value="doubao-pro">doubao-pro（服务端代理）</option>
            <option value="deepseek-chat">deepseek-chat（服务端代理）</option>
          </select>
        </div>

        <div class="field">
          <label class="label" for="temp">温度　{{ Number(form.temperature).toFixed(1) }}</label>
          <input id="temp" v-model="form.temperature" type="range" min="0" max="1" step="0.1" style="width: 100%" />
          <span class="hint">服务端代理可读取该参数；本地模拟不使用温度。</span>
        </div>

        <div class="field">
          <label class="label" for="tokens">单次最大输出（tokens）</label>
          <input id="tokens" v-model="form.maxTokens" type="number" class="input" min="256" max="8192" step="128" />
          <span class="hint">服务端代理可读取该参数；本地模拟不限制输出 Token。</span>
        </div>

        <div class="alert alert-gold" style="margin-top: 4px">
          <AppIcon name="alert" :size="15" />
          <span class="tiny">温度高于 0.6 时，模型更容易脱离材料自由发挥，与「只依据材料」的约束冲突。</span>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
@media (max-width: 1100px) {
  .cfg-grid { grid-template-columns: 1fr !important; }
}
</style>
