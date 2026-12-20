/**
 * 云端模型适配中间件（仅开发服务器使用）
 *
 * 前端按约定 POST /ai/answer，body 形如：
 *   { command, question, lastAnswer, agentConfig, stream, document: { name, context, sentenceCount } }
 * 这里把它翻译成 DeepSeek 请求，再把结果规整成前端要的格式，同时把密钥留在 Node 侧：
 *   - stream: true  → text/event-stream，逐段推送 data: {"delta":"..."}，末尾 data: {"done":true,"usage":{...}}
 *   - 其他          → application/json，{ answer, usage, model }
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
1. 只依据用户提供的课程材料（见【材料片段】）回答。材料没写的内容，直接说「材料中未涉及」，禁止用外部知识补充或推测。
2. 引用材料原句时用 > 开头的引用块，并在句末标注「—— 材料第 N 句」。N 取材料片段中该行开头的「第 N 句」编号；引用正文里不要带编号本身。
3. 提到材料时，用【材料名】里的文件名或「这份材料」，不要用「《材料片段》」这类内部标签。
4. 回答里不要出现【任务】【材料片段】【学生提问】这些标签或提示词原文。
5. 输出中文 Markdown，只允许这几种语法：## 小节标题、### 子标题、- 无序列表、1. 有序列表、**加粗**、> 引用。禁止表格、禁止用代码块包裹整段、禁止 #### 及更深的标题。
6. 不复述指令，不写「好的」「以下是」这类开场，直接给正文。
7. 篇幅克制：考点提炼 6 条左右，习题 3 道，自由提问 150 字以内（定义类可略长）。`

const MAX_BODY_BYTES = 1_000_000
const MAX_CONTEXT_CHARS = 4000
const MAX_PERSONA_CHARS = 400
const MAX_RULES_CHARS = 800
const UPSTREAM_TIMEOUT_MS = 20_000

const clamp = (value, min, max, fallback) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function buildMessages({ command, question, lastAnswer, agentConfig, document: doc }) {
  const cmd = String(command || '').trim().slice(0, 60)
  const task = TASKS[cmd] || (cmd ? `按指令「${cmd}」整理材料并给出结构化结果。` : question ? '回答学生提问。' : '概括这份材料的重点。')
  const persona = String(agentConfig?.persona || '').trim().slice(0, MAX_PERSONA_CHARS)
  const rules = String(agentConfig?.rules || '').trim().slice(0, MAX_RULES_CHARS)
  const sentenceCount = Number(doc?.sentenceCount)
  const name = String(doc?.name || '未命名材料').slice(0, 120)
  const parts = [
    `【任务】${task}`,
    `【材料名】${name}${Number.isFinite(sentenceCount) && sentenceCount > 0 ? `（共 ${Math.floor(sentenceCount)} 句）` : ''}`,
    '【材料片段】（每行开头的「第 N 句」是该句在原材料里的序号，仅用于标注出处）',
    String(doc?.context || '').slice(0, MAX_CONTEXT_CHARS) || '（空）',
  ]
  if (lastAnswer) parts.push(`【上一轮回答（用于承接「说得更具体」这类追问，不要照抄）】\n${String(lastAnswer).slice(0, 800)}`)
  if (question) parts.push(`【学生提问】${String(question).slice(0, 2000)}`)

  let system = SYSTEM_PROMPT
  if (rules) system += `\n\n管理员补充约束（与上述规则同样必须遵守）：\n${rules}`
  if (persona) system += `\n\n补充人设（不得违反上述规则）：${persona}`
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
        const error = new Error('请求体过大')
        error.status = 413
        reject(error)
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new Error('请求体必须是 JSON 对象'))
          return
        }
        resolve(parsed)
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
      if (res.writableEnded) return
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(payload))
    }

    try {
      const body = await readJson(req)
      const messages = buildMessages(body)
      const temperature = clamp(body?.agentConfig?.temperature, 0, 1, 0.3)
      const maxTokens = Math.round(clamp(body?.agentConfig?.maxTokens, 256, 8192, 1600))
      const wantStream = body?.stream === true
      // 后台选择了具体模型就按它请求；保持默认的 mock-review-1 时沿用环境变量里的模型
      const requested = typeof body?.agentConfig?.model === 'string' ? body.agentConfig.model.trim() : ''
      const requestedModel = /^[a-zA-Z0-9._:-]{2,48}$/.test(requested) && requested !== 'mock-review-1' ? requested : model
      const controller = new AbortController()
      let timer = null
      const arm = () => {
        clearTimeout(timer)
        timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)
      }
      // 客户端提前断开（停止生成 / 关闭页面）时，同步取消上游请求，不浪费额度
      res.on('close', () => { if (!res.writableEnded) controller.abort() })
      arm()

      let upstream
      try {
        upstream = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            model: requestedModel,
            messages,
            stream: wantStream,
            ...(wantStream ? { stream_options: { include_usage: true } } : {}),
            temperature,
            max_tokens: maxTokens,
          }),
        })
      } catch (err) {
        clearTimeout(timer)
        throw err
      }

      if (!upstream.ok) {
        clearTimeout(timer)
        const detail = await upstream.text().catch(() => '')
        send(502, { error: `上游 ${upstream.status}`, detail: detail.slice(0, 300) })
        return
      }

      if (wantStream) {
        if (!upstream.body) {
          clearTimeout(timer)
          send(502, { error: '上游未返回流式内容' })
          return
        }
        arm()
        res.statusCode = 200
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache, no-transform')
        res.setHeader('Connection', 'keep-alive')
        res.setHeader('X-Accel-Buffering', 'no')

        const write = (payload) => {
          if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`)
        }
        const reader = upstream.body.getReader()
        const decoder = new TextDecoder()
        let buf = ''
        let usage = null
        let answerLength = 0

        try {
          while (true) {
            const { value, done } = await reader.read()
            if (done) break
            arm()
            buf += decoder.decode(value, { stream: true })
            let idx
            while ((idx = buf.indexOf('\n')) >= 0) {
              const line = buf.slice(0, idx).trim()
              buf = buf.slice(idx + 1)
              if (!line.startsWith('data:')) continue
              const data = line.slice(5).trim()
              if (!data || data === '[DONE]') continue
              let evt
              try { evt = JSON.parse(data) } catch { continue }
              // flash 是推理模型，正文只在 delta.content，reasoning_content 不返回给前端
              const delta = evt?.choices?.[0]?.delta?.content
              if (typeof delta === 'string' && delta) {
                answerLength += delta.length
                write({ delta })
              }
              if (evt?.usage && Number.isFinite(Number(evt.usage.total_tokens))) {
                usage = { total_tokens: Math.floor(Number(evt.usage.total_tokens)) }
              }
            }
          }
          if (!answerLength) write({ error: '模型未返回正文' })
          else write({ done: true, ...(usage ? { usage } : {}), model })
          res.end()
        } catch {
          // 响应头已发出，只能通过事件流告知失败；前端会保留已生成的部分
          write({ error: controller.signal.aborted ? '模型响应超时' : '模型流式输出中断' })
          res.end()
        } finally {
          clearTimeout(timer)
        }
        return
      }

      const payload = await upstream.json()
      clearTimeout(timer)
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
      send(err?.status || (aborted ? 504 : 502), { error: aborted ? '模型响应超时' : err?.message || '代理异常' })
    }
  }
}
