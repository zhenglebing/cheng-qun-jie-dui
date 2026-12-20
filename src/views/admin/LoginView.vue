<script setup>
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import AppLogo from '@/components/AppLogo.vue'
import { useSessionStore } from '@/stores/session'

const router = useRouter()
const route = useRoute()
const store = useSessionStore()

const user = ref('admin')
const password = ref('')
const error = ref('')
const showPwd = ref(false)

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
        <AppLogo class="login-logo" :size="36" />
        <div>
          <div style="font-size: 14px; font-weight: 600">管理后台</div>
          <div class="tiny dim">Review-AI</div>
        </div>
      </div>

      <form @submit.prevent="submit">
        <div class="field">
          <label class="label" for="user">账号</label>
          <div class="auth-input">
            <AppIcon name="user" :size="15" />
            <input id="user" v-model="user" class="input" autocomplete="username" placeholder="admin" />
          </div>
        </div>
        <div class="field">
          <label class="label" for="pwd">密码</label>
          <div class="auth-input has-toggle">
            <AppIcon name="lock" :size="15" />
            <input
              id="pwd"
              v-model="password"
              class="input"
              :type="showPwd ? 'text' : 'password'"
              autocomplete="current-password"
              placeholder="请输入密码"
            />
            <button
              class="pwd-toggle"
              type="button"
              :aria-label="showPwd ? '隐藏密码' : '显示密码'"
              :aria-pressed="showPwd"
              :title="showPwd ? '隐藏密码' : '显示密码'"
              @click="showPwd = !showPwd"
            >
              <AppIcon :name="showPwd ? 'eye-off' : 'eye'" :size="15" />
            </button>
          </div>
        </div>

        <p v-if="error" class="alert alert-danger" style="margin-bottom: 14px">
          <AppIcon name="alert-circle" :size="15" />
          <span>{{ error }}</span>
        </p>

        <button class="btn btn-primary btn-block" type="submit">
          <AppIcon name="login" :size="15" />
          登录
        </button>
      </form>

      <div class="alert alert-gold" style="margin-top: 18px; flex-direction: column; gap: 6px">
        <span><strong>演示账号</strong>　admin / admin123</span>
        <span class="tiny">该账号仅用于原型演示，前端校验不具备真实鉴权能力（见设计说明书 8.7 节）。</span>
        <button class="btn btn-secondary btn-sm" type="button" style="margin-top: 4px; align-self: flex-start" @click="useDemo">
          <AppIcon name="sparkles" :size="13" />
          一键填入
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login-logo { border-radius: 10px; box-shadow: 0 4px 12px rgba(27, 75, 90, .22); }
.auth-input { position: relative; }
.auth-input > .app-icon {
  position: absolute; left: 12px; top: 50%; transform: translateY(-50%);
  color: var(--ink-3); pointer-events: none;
  transition: color .15s;
}
.auth-input .input { padding-left: 35px; }
.auth-input.has-toggle .input { padding-right: 40px; }
.auth-input:focus-within > .app-icon { color: var(--primary); }
.pwd-toggle {
  position: absolute; right: 5px; top: 50%; transform: translateY(-50%);
  width: 30px; height: 30px; border-radius: 8px;
  display: grid; place-items: center; color: var(--ink-3);
  transition: background .15s, color .15s;
}
.pwd-toggle:hover { background: var(--primary-soft); color: var(--primary); }
</style>
