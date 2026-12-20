<script setup>
import { ref, computed, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'
import { showToast } from '@/utils/toast'
import { hasServerProxy } from '@/services/api'

const store = useSessionStore()

const MODELS = [
  { value: 'mock-review-1', label: 'mock-review-1（本地模拟）' },
  { value: 'deepseek-flash', label: 'deepseek-flash（服务端代理 · 默认）' },
  { value: 'deepseek-chat', label: 'deepseek-chat（服务端代理）' },
  { value: 'deepseek-reasoner', label: 'deepseek-reasoner（服务端代理）' },
  { value: 'doubao-pro', label: 'doubao-pro（服务端代理）' },
]

const form = ref({ ...store.agentConfig })

const toComparable = (cfg) => ({
  persona: String(cfg.persona || '').trim(),
  rules: String(cfg.rules || '').trim(),
  model: cfg.model,
  temperature: Math.round(Number(cfg.temperature) * 10) / 10,
  maxTokens: Number(cfg.maxTokens),
  enabled: Boolean(cfg.enabled),
})
const dirty = computed(() => JSON.stringify(toComparable(form.value)) !== JSON.stringify(toComparable(store.agentConfig)))
const modelOptions = computed(() => (
  MODELS.some((m) => m.value === form.value.model)
    ? MODELS
    : [{ value: form.value.model, label: `${form.value.model}（自定义）` }, ...MODELS]
))
const usingProxyModel = computed(() => form.value.model !== 'mock-review-1')
const proxyMissing = computed(() => usingProxyModel.value && !hasServerProxy)

// 保存或其它页面改动配置后，表单跟随刷新，避免脏状态判断失真
watch(() => store.agentConfig, (cfg) => { form.value = { ...cfg } }, { deep: true })

function save() {
  const persona = form.value.persona.trim()
  if (!persona) { showToast('人设不能为空', 'error'); return }
  const rawTemp = Number(form.value.temperature)
  if (!Number.isFinite(rawTemp)) { showToast('温度需要是 0 到 1 之间的数字', 'error'); return }
  const rawTokens = Number(form.value.maxTokens)
  if (!Number.isFinite(rawTokens)) { showToast('单次最大输出需要填写数字', 'error'); return }
  const temperature = Math.round(Math.min(1, Math.max(0, rawTemp)) * 10) / 10
  const maxTokens = Math.round(Math.min(8192, Math.max(256, rawTokens)))
  store.saveAgentConfig({
    ...form.value,
    persona,
    rules: form.value.rules.trim(),
    temperature,
    maxTokens,
  })
  form.value = { ...store.agentConfig }
  const clamped = maxTokens !== Math.round(rawTokens) || temperature !== rawTemp
  showToast(clamped ? '配置已保存（超出范围的参数已自动修正）' : '配置已保存', 'success')
}

function reset() {
  form.value = { ...store.agentConfig }
}
</script>

<template>
  <div>
    <div class="admin-head">
      <h1>智能体配置</h1>
      <p>人设与指令约束决定回答风格；修改后对新发起的提问生效</p>
    </div>

    <div class="alert alert-info" style="margin-bottom: 16px">
      <AppIcon name="shield" :size="16" />
      <span>
        当前回答来源：<strong>{{ hasServerProxy ? '服务端代理已配置' : '本地材料检索（模拟回答）' }}</strong>。
        模型密钥只保存在服务端；未配置代理时，应用只在本机按材料内容做检索与摘录。
      </span>
    </div>

    <div class="alert alert-gold" v-if="proxyMissing" style="margin-bottom: 16px">
      <AppIcon name="alert" :size="16" />
      <span>
        已选择服务端模型 <strong>{{ form.model }}</strong>，但当前构建没有配置服务端代理（VITE_ASSISTANT_API_URL）。
        开发时请在 .env.local 填写并重启；静态部署时会自动回落到本地检索。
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
          <textarea id="persona" v-model="form.persona" class="textarea" maxlength="400"></textarea>
          <span class="hint">本地检索不调用模型；服务端代理会把这段人设附在系统提示词后面（最多 400 字）。</span>
        </div>

        <div class="field">
          <label class="label" for="rules">指令约束</label>
          <textarea id="rules" v-model="form.rules" class="textarea" style="min-height: 140px" maxlength="800"></textarea>
          <span class="hint">一行一条，服务端代理会与内置硬性规则一并生效；最多 800 字。</span>
        </div>

        <label class="check-row" style="margin-bottom: 16px">
          <input v-model="form.enabled" type="checkbox" />
          启用当前智能体（停用后一律使用本地检索）
        </label>

        <div style="display: flex; gap: 10px; flex-wrap: wrap">
          <button class="btn btn-primary" type="button" @click="save">
            <AppIcon name="check" :size="15" />
            保存配置
          </button>
          <button class="btn btn-secondary" type="button" :disabled="!dirty" @click="reset">撤销修改</button>
        </div>
      </section>

      <section class="card card-pad">
        <h2 class="card-title" style="margin-bottom: 16px">生成参数</h2>

        <div class="field">
          <label class="label" for="model">模型</label>
          <select id="model" v-model="form.model" class="select">
            <option v-for="m in modelOptions" :key="m.value" :value="m.value">{{ m.label }}</option>
          </select>
          <span class="hint">选 mock-review-1 时沿用 .env.local 的 DEEPSEEK_MODEL；选择其它模型则由服务端代理按该模型名请求。</span>
        </div>

        <div class="field">
          <label class="label" for="temp">温度　{{ Number(form.temperature).toFixed(1) }}</label>
          <input id="temp" v-model="form.temperature" type="range" min="0" max="1" step="0.1" style="width: 100%" />
          <span class="hint">范围 0–1，服务端代理会读取该参数；本地检索不使用温度。</span>
        </div>

        <div class="field">
          <label class="label" for="tokens">单次最大输出（tokens）</label>
          <input id="tokens" v-model="form.maxTokens" type="number" class="input" min="256" max="8192" step="128" />
          <span class="hint">范围 256–8192，服务端代理会读取该参数；本地检索不限制输出长度。</span>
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
