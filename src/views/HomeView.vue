<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import AppLogo from '@/components/AppLogo.vue'
import { useSessionStore } from '@/stores/session'

const router = useRouter()
const store = useSessionStore()

const hasDoc = computed(() => store.docs.length > 0)

const features = [
  { icon: 'list', title: '考点提炼', desc: '把一章几十页的材料压缩成可背诵的考点清单，按定义、流程、对比自动归类。' },
  { icon: 'book', title: '习题生成', desc: '围绕材料原文出理解题，答案可回溯到具体句子，不是凭空编的题库。' },
  { icon: 'message', title: '知识点答疑', desc: '针对具体问题检索材料，先给结论再给依据，材料没写就明确说没有。' },
]

const steps = [
  { no: 1, title: '上传材料', desc: 'TXT / Markdown 直接拖进来，本地解析，不上传服务器。' },
  { no: 2, title: '选一条指令', desc: '提炼考点、生成习题或直接提问，结果按段流式返回。' },
  { no: 3, title: '带走结果', desc: '一键复制或导出 Markdown，会话自动留在历史记录里。' },
]

const points = ['本地解析，材料不离开设备', '结论标注原文出处', '不注册也能用']

function start() {
  // 「上传材料开始」始终进工作台：有材料时是继续用，没材料时是首传
  router.push('/workbench')
}
</script>

<template>
  <main class="page">
    <section class="hero">
      <div class="hero-grid">
        <div>
          <span class="hero-kicker">
            <AppIcon name="sparkles" :size="13" />
            只依据你上传的课程材料作答
          </span>
          <h1>把课程材料变成<br /><em>能背、能练、能问</em>的复习助手</h1>
          <p class="hero-lead">
            上传一章讲义，三分钟内拿到考点清单、配套习题和逐句可溯源的答疑。
            不做泛泛的通用问答，每一条结论都能指回材料原文。
          </p>
          <div class="hero-actions">
            <button class="btn btn-primary" type="button" @click="start">
              <AppIcon name="upload" :size="16" />
              上传材料开始
            </button>
            <RouterLink class="btn btn-secondary" to="/history">
              <AppIcon name="history" :size="16" />
              查看历史记录
            </RouterLink>
          </div>
          <div class="hero-points">
            <span v-for="p in points" :key="p" class="hero-point"><span class="dot"></span>{{ p }}</span>
          </div>
        </div>

        <div class="hero-preview" aria-hidden="true">
          <div class="preview-bar">
            <span class="preview-dot"></span><span class="preview-dot"></span><span class="preview-dot"></span>
            <span class="preview-title">Review-AI · crm.txt</span>
          </div>
          <div class="preview-chat">
            <div class="preview-user">材料里关于版本控制的关键点有哪些？</div>
            <div class="preview-ai">
              <AppLogo class="preview-ai-avatar" :size="24" />
              <div class="preview-ai-body">
                <strong>结论</strong>：版本控制用于记录文件的历史变更，并支持多人协作开发，降低多人改同一份文件时的冲突。
                <div class="preview-quote">版本控制用于记录文件的历史变更，支持多人协作开发。　—— 材料第 3 句</div>
                <div class="preview-chips">
                  <span class="preview-chip">已定位到原文</span>
                  <span class="preview-chip">只依据材料</span>
                  <span class="preview-chip">可继续追问</span>
                </div>
              </div>
            </div>
          </div>
          <div class="preview-float">
            <span class="dot"></span>
            已标注出处 · 材料第 3 句
          </div>
        </div>
      </div>
    </section>

    <section>
      <div class="grid-3">
        <article v-for="f in features" :key="f.title" class="card feature">
          <div class="feature-icon"><AppIcon :name="f.icon" :size="19" /></div>
          <h3>{{ f.title }}</h3>
          <p>{{ f.desc }}</p>
        </article>
      </div>
    </section>

    <section style="margin-top: 44px">
      <div class="card-head" style="margin-bottom: 14px">
        <h2 class="card-title">怎么用</h2>
        <span class="tiny dim">三步，不需要注册</span>
      </div>
      <div class="steps">
        <div v-for="s in steps" :key="s.no" class="card step">
          <span class="step-no">{{ s.no }}</span>
          <div>
            <h3 style="font-size: 13.5px; font-weight: 600; margin-bottom: 3px">{{ s.title }}</h3>
            <p class="tiny muted" style="line-height: 1.7">{{ s.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <section v-if="hasDoc" class="card card-pad" style="margin-top: 24px">
      <div class="card-head" style="margin-bottom: 0">
        <div>
          <h2 class="card-title">接着上次的材料继续</h2>
          <p class="tiny dim" style="margin-top: 2px">{{ store.activeDoc?.name }} · {{ store.activeDoc?.chars }} 字符</p>
        </div>
        <RouterLink class="btn btn-primary btn-sm" :to="`/chat/${store.activeDocId}`">
          继续复习
          <AppIcon name="right" :size="14" />
        </RouterLink>
      </div>
    </section>
  </main>
</template>
