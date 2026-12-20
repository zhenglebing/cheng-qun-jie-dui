<script setup>
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { useSessionStore } from '@/stores/session'

const router = useRouter()
const route = useRoute()
const store = useSessionStore()

const user = ref('admin')
const password = ref('')
const error = ref('')

function submit() {
  error.value = ''
  const ok = store.login(user.value.trim(), password.value)
  if (!ok) { error.value = '账号或密码不正确'; return }
  // 只允许跳回后台内部路径，避免被构造的 redirect 带到站外
  const raw = typeof route.query.redirect === 'string' ? route.query.redirect : '/admin'
  const redirect = raw.startsWith('/admin') && !raw.startsWith('//') ? raw : '/admin'
  router.replace(redirect)
}

function useDemo() {
  user.value = 'admin'
  password.value = 'admin123'
}
</script>

<template>
  <div class="auth-wrap">
    <div class="card auth-card">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 22px">
        <span class="brand-mark">R</span>
        <div>
          <div style="font-size: 14px; font-weight: 600">管理后台</div>
          <div class="tiny dim">Review-AI</div>
        </div>
      </div>

      <form @submit.prevent="submit">
        <div class="field">
          <label class="label" for="user">账号</label>
          <input id="user" v-model="user" class="input" autocomplete="username" placeholder="admin" />
        </div>
        <div class="field">
          <label class="label" for="pwd">密码</label>
          <input id="pwd" v-model="password" type="password" class="input" autocomplete="current-password" placeholder="请输入密码" />
        </div>

        <p v-if="error" class="alert alert-danger" style="margin-bottom: 14px">{{ error }}</p>

        <button class="btn btn-primary btn-block" type="submit">
          <AppIcon name="login" :size="15" />
          登录
        </button>
      </form>

      <div class="alert alert-gold" style="margin-top: 18px; flex-direction: column; gap: 6px">
        <span><strong>演示账号</strong>　admin / admin123</span>
        <span class="tiny">该账号仅用于原型演示，前端校验不具备真实鉴权能力（见设计说明书 8.7 节）。</span>
        <button class="btn btn-secondary btn-sm" type="button" style="margin-top: 4px; align-self: flex-start" @click="useDemo">
          一键填入
        </button>
      </div>
    </div>
  </div>
</template>
