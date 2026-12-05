<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { MAX_DOCUMENT_CHARACTERS, useSessionStore } from '@/stores/session'
import { parseFile, formatSize } from '@/services/api'
import { showToast } from '@/utils/toast'

const router = useRouter()
const store = useSessionStore()

const isOver = ref(false)
const busy = ref(false)
const fileInput = ref(null)
const pasteMode = ref(false)
const pasteTitle = ref('')
const pasteText = ref('')

const active = computed(() => store.activeDoc)

function openPicker() {
  fileInput.value?.click()
}

async function handleFiles(files) {
  const list = Array.from(files || [])
  if (!list.length || busy.value) return
  busy.value = true
  try {
    for (const file of list) {
      try {
        const parsed = await parseFile(file)
        store.addDoc(parsed)
        showToast(`已解析 ${file.name}（${parsed.text.length} 字符）`, 'success')
      } catch (err) {
        showToast(`${file.name}：${err.message || '解析失败'}`, 'error', 3200)
      }
    }
  } finally {
    busy.value = false
    if (fileInput.value) fileInput.value.value = ''
  }
}

function onDrop(e) {
  isOver.value = false
  handleFiles(e.dataTransfer?.files)
}

function onPick(e) {
  handleFiles(e.target.files)
}

function submitPaste() {
  const text = pasteText.value.trim()
  if (text.length < 40) {
    showToast('至少粘贴 40 个字符的材料内容', 'error')
    return
  }
  if (text.length > MAX_DOCUMENT_CHARACTERS) {
    showToast(`单份材料最多支持 ${MAX_DOCUMENT_CHARACTERS.toLocaleString()} 个字符，请拆分后添加`, 'error', 3200)
    return
  }
  store.addDoc({
    name: (pasteTitle.value.trim() || '粘贴的材料') + '.txt',
    size: new Blob([text]).size,
    ext: 'txt',
    text,
  })
  pasteTitle.value = ''
  pasteText.value = ''
  pasteMode.value = false
  showToast('已添加到材料列表', 'success')
}

function goChat() {
  if (!active.value) return
  router.push(`/chat/${active.value.id}`)
}

function remove(id) {
  store.removeDoc(id)
  showToast('已移除该材料')
}

const when = (ts) => new Date(ts).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <main class="page page-narrow">
    <div class="card-head" style="margin-bottom: 18px">
      <div>
        <h1 style="font-size: 20px; font-weight: 600">工作台</h1>
        <p class="small muted" style="margin-top: 3px">上传课程材料，材料在浏览器本地解析，不会离开你的设备</p>
      </div>
      <button class="btn btn-secondary btn-sm" @click="pasteMode = !pasteMode">
        <AppIcon name="edit" :size="14" />
        {{ pasteMode ? '收起粘贴框' : '直接粘贴文本' }}
      </button>
    </div>

    <input
      ref="fileInput"
      type="file"
      accept=".txt,.md,.markdown,.csv,.json,.html,.htm"
      multiple
      class="sr-only"
      @change="onPick"
    />

    <div
      v-if="!pasteMode"
      class="dropzone"
      :class="{ 'is-over': isOver }"
      role="button"
      tabindex="0"
      @click="openPicker"
      @keydown.enter.prevent="openPicker"
      @keydown.space.prevent="openPicker"
      @dragover.prevent="isOver = true"
      @dragenter.prevent="isOver = true"
      @dragleave.prevent="isOver = false"
      @drop.prevent="onDrop"
    >
      <div class="dropzone-icon"><AppIcon name="upload" :size="28" /></div>
      <p style="font-size: 13.5px; font-weight: 500">
        {{ busy ? '正在解析…' : '把材料拖到这里，或点击选择文件' }}
      </p>
      <p class="tiny dim" style="margin-top: 4px">支持 TXT / Markdown / CSV / JSON，单份材料最多 {{ MAX_DOCUMENT_CHARACTERS.toLocaleString() }} 个字符</p>
    </div>

    <div v-else class="card card-pad">
      <div class="field">
        <label class="label" for="paste-title">材料名称</label>
        <input id="paste-title" v-model="pasteTitle" class="input" placeholder="例如：数据结构 第5章 树与二叉树" />
      </div>
      <div class="field">
        <label class="label" for="paste-text">材料内容</label>
        <textarea id="paste-text" v-model="pasteText" class="textarea" style="min-height: 180px" placeholder="把章节内容粘贴到这里…" />
      </div>
      <button class="btn btn-primary" @click="submitPaste">
        <AppIcon name="plus" :size="15" />
        添加到材料列表
      </button>
    </div>

    <section style="margin-top: 28px">
      <div class="card-head">
        <h2 class="card-title">材料列表</h2>
        <span class="tiny dim">{{ store.docs.length }} 份</span>
      </div>

      <div v-if="!store.docs.length" class="card">
        <div class="empty">
          <AppIcon name="file" :size="26" />
          <p class="empty-title">还没有材料</p>
          <p class="tiny">先上传一份讲义，再选择要复习的那份</p>
        </div>
      </div>

      <div v-else>
        <div
          v-for="doc in store.docs"
          :key="doc.id"
          class="doc-row"
          :class="{ 'is-active': doc.id === store.activeDocId }"
        >
          <button
            class="doc-select"
            type="button"
            :aria-pressed="doc.id === store.activeDocId"
            @click="store.setActiveDoc(doc.id)"
          >
            <span class="doc-icon"><AppIcon name="file" :size="17" /></span>
            <span class="doc-meta">
              <span class="doc-name">{{ doc.name }}</span>
              <span class="doc-sub">
                {{ formatSize(doc.size) }} · {{ doc.chars }} 字符 · {{ when(doc.createdAt) }}
              </span>
            </span>
            <span v-if="doc.id === store.activeDocId" class="badge badge-ok">当前</span>
          </button>
          <button class="btn btn-ghost btn-sm" type="button" aria-label="移除材料" @click="remove(doc.id)">
            <AppIcon name="trash" :size="15" />
          </button>
        </div>
      </div>

      <div style="margin-top: 18px; display: flex; gap: 10px; align-items: center">
        <button class="btn btn-primary" :disabled="!active" @click="goChat">
          <AppIcon name="sparkles" :size="15" />
          用这份材料开始复习
        </button>
        <span v-if="active" class="tiny dim">已选：{{ active.name }}</span>
        <span v-else class="tiny dim">请先选中一份材料</span>
      </div>
    </section>
  </main>
</template>
