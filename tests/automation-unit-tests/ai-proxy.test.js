import { describe, it, expect, vi, afterEach } from 'vitest'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import { createAssistantMiddleware } from '../../server/ai-proxy.mjs'

// 用最小可读流模拟 connect 的请求对象，避免真实网络监听
function makeReq(body = '', method = 'POST') {
  const req = new Readable({ read() {} })
  req.method = method
  req.destroy = vi.fn(() => { req.emit('close') })
  process.nextTick(() => {
    req.push(body)
    req.push(null)
  })
  return req
}

// 用事件发射器模拟 connect 的响应对象，记录状态码、响应头和所有分片
function makeRes() {
  const res = new EventEmitter()
  res.statusCode = 200
  res.headers = {}
  res.chunks = []
  res.writableEnded = false
  res.setHeader = (name, value) => { res.headers[name] = value }
  res.write = (chunk) => { res.chunks.push(String(chunk)); return true }
  res.end = (chunk) => {
    if (chunk != null) res.chunks.push(String(chunk))
    res.writableEnded = true
    res.emit('finish')
  }
  return res
}

async function invoke(body, { fetchImpl = vi.fn(), method = 'POST' } = {}) {
  vi.stubGlobal('fetch', fetchImpl)
  const next = vi.fn()
  const res = makeRes()
  const req = makeReq(body, method)
  await createAssistantMiddleware({
    apiKey: 'test-key',
    model: 'deepseek-flash',
    baseUrl: 'https://upstream.example/v1/',
  })(req, res, next)
  return { req, res, next, fetchMock: fetchImpl }
}

const jsonBody = (patch = {}) => JSON.stringify({
  command: '考点提炼',
  question: '版本控制的作用？',
  document: { name: 'crm.txt', context: '第 3 句：版本控制用于记录文件的历史变更。', sentenceCount: 6 },
  agentConfig: { persona: '严谨助教', rules: '只依据材料', temperature: 0.3, maxTokens: 1024 },
  ...patch,
})

const parseJsonResponse = (res) => JSON.parse(res.chunks.join(''))
const parseSseEvents = (res) => res.chunks.join('')
  .split('\n\n')
  .filter(Boolean)
  .map((block) => JSON.parse(block.slice(6)))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('请求方法与请求体校验', () => {
  it('OPTIONS 预检直接返回 204，不调用上游也不进入后续中间件', async () => {
    const fetchMock = vi.fn()
    const { res, next } = await invoke('', { fetchImpl: fetchMock, method: 'OPTIONS' })
    expect(res.statusCode).toBe(204)
    expect(res.chunks).toEqual([])
    expect(next).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('非 POST 请求交给后续中间件处理', async () => {
    const fetchMock = vi.fn()
    const { res, next } = await invoke('', { fetchImpl: fetchMock, method: 'GET' })
    expect(next).toHaveBeenCalledTimes(1)
    expect(res.chunks).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('请求体不是合法 JSON 时返回 502 与明确错误', async () => {
    const { res } = await invoke('{not json')
    expect(res.statusCode).toBe(502)
    expect(parseJsonResponse(res).error).toBe('请求体不是合法 JSON')
  })

  it('请求体超过 1 MB 时返回 413', async () => {
    const { res, req } = await invoke('x'.repeat(1_000_001))
    expect(res.statusCode).toBe(413)
    expect(parseJsonResponse(res).error).toBe('请求体过大')
    expect(req.destroy).toHaveBeenCalled()
  })
})

describe('非流式代理', () => {
  it('向上游发送规整后的提示词与参数，并把答案 trim 后返回', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: '  这是答案  ' }, finish_reason: 'stop' }],
      usage: { total_tokens: 7 },
      model: 'upstream-model',
    }), { status: 200, headers: { 'content-type': 'application/json' } }))

    const { res } = await invoke(jsonBody({
      agentConfig: { persona: '严谨助教', rules: '只依据材料', temperature: 9, maxTokens: 1 },
    }), { fetchImpl: fetchMock })

    expect(res.statusCode).toBe(200)
    expect(parseJsonResponse(res)).toEqual({
      answer: '这是答案',
      usage: { total_tokens: 7 },
      model: 'upstream-model',
    })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://upstream.example/v1/chat/completions')
    expect(init.headers.Authorization).toBe('Bearer test-key')
    const payload = JSON.parse(init.body)
    expect(payload).toMatchObject({ model: 'deepseek-flash', stream: false, temperature: 1, max_tokens: 256 })
    expect(payload.messages[0].content).toContain('管理员补充约束（与上述规则同样必须遵守）：\n只依据材料')
    expect(payload.messages[0].content).toContain('补充人设（不得违反上述规则）：严谨助教')
    expect(payload.messages[1].content).toContain('第 3 句：版本控制用于记录文件的历史变更。')
    expect(payload.messages[1].content).toContain('【学生提问】版本控制的作用？')
  })

  it('上游没有正文时返回 502 并带上 finish_reason', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: '   ' }, finish_reason: 'length' }],
    }), { status: 200 }))
    const { res } = await invoke(jsonBody(), { fetchImpl: fetchMock })
    expect(res.statusCode).toBe(502)
    expect(parseJsonResponse(res)).toEqual({ error: '模型未返回正文', finish: 'length' })
  })

  it('上游返回错误时透传状态码与截断后的详情', async () => {
    const fetchMock = vi.fn(async () => new Response('x'.repeat(500), { status: 401 }))
    const { res } = await invoke(jsonBody(), { fetchImpl: fetchMock })
    expect(res.statusCode).toBe(502)
    expect(parseJsonResponse(res)).toEqual({ error: '上游 401', detail: 'x'.repeat(300) })
  })
})

describe('流式代理', () => {
  it('只转发正文增量，过滤推理内容，并在末尾写入 usage 与 model', async () => {
    const sse = [
      { choices: [{ delta: { content: '第一段' } }] },
      { choices: [{ delta: { reasoning_content: '隐藏推理' } }] },
      { choices: [{ delta: { content: '第二段' } }], usage: { total_tokens: 9 } },
    ].map((e) => `data: ${JSON.stringify(e)}\n`).join('') + 'data: [DONE]\n'

    const fetchMock = vi.fn(async () => new Response(sse, {
      status: 200, headers: { 'content-type': 'text/event-stream' },
    }))
    const { res } = await invoke(jsonBody({
      stream: true,
      agentConfig: { model: 'my-model' },
    }), { fetchImpl: fetchMock })

    expect(res.statusCode).toBe(200)
    expect(res.headers['Content-Type']).toBe('text/event-stream; charset=utf-8')
    expect(res.headers['Cache-Control']).toBe('no-cache, no-transform')
    expect(parseSseEvents(res)).toEqual([
      { delta: '第一段' },
      { delta: '第二段' },
      { done: true, usage: { total_tokens: 9 }, model: 'deepseek-flash' },
    ])
    expect(res.chunks.join('')).not.toContain('隐藏推理')

    const payload = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(payload.model).toBe('my-model')
    expect(payload.stream).toBe(true)
    expect(payload.stream_options).toEqual({ include_usage: true })
  })

  it('默认模型名不会作为上游模型透传', async () => {
    const sse = `data: ${JSON.stringify({ choices: [{ delta: { content: '答案' } }] })}\n`
    const fetchMock = vi.fn(async () => new Response(sse, { status: 200 }))
    await invoke(jsonBody({
      stream: true,
      agentConfig: { model: 'mock-review-1' },
    }), { fetchImpl: fetchMock })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).model).toBe('deepseek-flash')
  })
})
