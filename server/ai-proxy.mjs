/**
 * 云端模型适配中间件（仅开发服务器使用）
 *
 * 前端按约定 POST /ai/answer，body 形如：
 *   { command, question, lastAnswer, agentConfig, document: { name, context } }
 * 这里把它翻译成 DeepSeek 请求，再把结果规整成前端要的 { answer, usage }，同时把密钥留在 Node 侧。
 *
 * 统一使用 flash 档模型：单价低、响应快，复习助教这类短问答足够用。
 */

const TASKS = {
  考点提炼: '提炼核心考点。每条一行，格式为：`N. **标签**　一句话内容`，标签只能取 定义 / 流程 / 性能 / 对比 / 要点 之一。',
  习题生成: '生成 3 道理解题。每题用 ### 第 N 题（标签），下面给 **问** 与 **参考答案**，答案必须能回溯到材料原句。',
  章节小结: '写本章小结：4–6 条要点，最后一句给出复习顺序建议。',
}

const SYSTEM_PROMPT = `你是「Review-AI」的课程复习助教，服务对象是大学生。

硬性规则：
1. 只依据用户给出的《材料片段》回答。材料没写的内容，直接说「材料中未涉及」，禁止用外部知识补充或推测。
2. 引用材料原句时用 > 开头的引用块，并在句末标注「—— 材料第 N 句」。
3. 输出中文 Markdown，只允许这几种语法：## 小节标题、### 子标题、- 无序列表、1. 有序列表、**加粗**、> 引用。禁止表格、禁止用代码块包裹整段、禁止 #### 及更深的标题。
4. 不复述指令，不写「好的」「以下是」这类开场，直接给正文。
5. 篇幅克制：考点提炼 6 条左右，习题 3 道，自由提问 150 字以内（定义类可略长）。`

const MAX_BODY_BYTES = 1_000_000
const MAX_CONTEXT_CHARS = 4000
const UPSTREAM_TIMEOUT_MS = 20000

function buildMessages({ command, question, lastAnswer, agentConfig, document: doc }) {
  const task = TASKS[command] || (question ? '回答学生提问。' : '概括这份材料的重点。')
  const persona = String(agentConfig?.persona || '').trim()
  const parts = [
    `【任务】${task}`,
    `【材料名】${doc?.name || '未命名材料'}`,
    '【材料片段】',
    String(doc?.context || '').slice(0, MAX_CONTEXT_CHARS) || '（空）',
  ]
  if (lastAnswer) parts.push(`【上一轮回答（用于承接「说得更具体」这类追问，不要照抄）】\n${String(lastAnswer).slice(0, 800)}`)
  if (question) parts.push(`【学生提问】${question}`)

  const system = persona && persona.length <= 400
    ? `${SYSTEM_PROMPT}\n\n补充人设（不得违反上述规则）：${persona}`
    : SYSTEM_PROMPT
  return [
    { role: 'system', content: system },
    { role: 'user', content: parts.join('\n\n') },
  ]
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

/**
 * 返回一个 connect 中间件，挂到 Vite 的 /ai/answer 上。
 */
export function createAssistantMiddleware({ apiKey, model = 'deepseek-flash', baseUrl = 'https://api.deepseek.com' }) {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`

  return async function assistantMiddleware(req, res, next) {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }
    if (req.method !== 'POST') {
      next()
      return
    }

    const send = (status, payload) => {
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(payload))
    }

    try {
      const body = await readJson(req)
      const messages = buildMessages(body)

      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          temperature: Number.isFinite(body?.agentConfig?.temperature) ? body.agentConfig.temperature : 0.3,
          max_tokens: 1600,
        }),
      })

      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => '')
        send(502, { error: `上游 ${upstream.status}`, detail: detail.slice(0, 300) })
        return
      }

      const payload = await upstream.json()
      // flash 是推理模型，正文只在 message.content，reasoning_content 不返回给前端
      const answer = String(payload?.choices?.[0]?.message?.content || '').trim()
      if (!answer) {
        send(502, { error: '模型未返回正文', finish: payload?.choices?.[0]?.finish_reason || 'unknown' })
        return
      }

      send(200, {
        answer,
        usage: { total_tokens: Number(payload?.usage?.total_tokens) || 0 },
        model: payload?.model || model,
      })
    } catch (err) {
      const aborted = err?.name === 'TimeoutError' || err?.name === 'AbortError'
      send(aborted ? 504 : 502, { error: aborted ? '模型响应超时' : err?.message || '代理异常' })
    }
  }
}
