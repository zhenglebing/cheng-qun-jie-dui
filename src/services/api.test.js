import { describe, it, expect, vi, afterEach } from 'vitest'
import { streamAnswer, suggestFollowUps, parseFile, formatSize, splitSentences, MIN_DOCUMENT_CHARACTERS } from './api'

const DOC = {
  id: 'doc-crm-1',
  name: 'crm.txt',
  text: [
    '软件配置管理是贯穿软件生命周期的活动。',
    '配置管理的主要内容包括版本控制、变更控制和配置审计。',
    '版本控制用于记录文件的历史变更，支持多人协作开发。',
    '变更控制要求所有修改都必须经过评审和批准。',
    '这份材料的格式要求如下：实验报告使用 A4 纸打印。',
    'HttpClient 是系统提供的 HTTP 客户端工具，用于发送请求。',
  ].join(''),
}

async function ask(options) {
  let text = ''
  let mode = ''
  let usage = null
  for await (const chunk of streamAnswer({
    ...options,
    onMode: (m) => { mode = m },
    onUsage: (tokens, source) => { usage = { tokens, source } },
  })) text += chunk
  return { text, mode, usage }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('splitSentences', () => {
  it('按标点切句并从 1 连续编号，跳过空行与 Markdown 标记', () => {
    const list = splitSentences('# 标题\n\n第一句话。第二句话！\n- 列表项内容；最后一句？')
    expect(list.map((s) => s.no)).toEqual([1, 2, 3, 4, 5])
    expect(list[0].text).toBe('标题')
    expect(list[2].text).toBe('第二句话！')
    expect(list[4].text).toBe('最后一句？')
  })

  it('英文句号不会切开小数与文件名', () => {
    const list = splitSentences('Node.js 运行在 V8 上。圆周率约等于 3.14。This is sentence one. This is sentence two.')
    expect(list.some((s) => s.text.includes('3.14'))).toBe(true)
    expect(list.some((s) => s.text.startsWith('Node.js'))).toBe(true)
    expect(list.filter((s) => s.text.startsWith('This is')).length).toBe(2)
  })
})

describe('本地检索回答', () => {
  it('命中时引用原句并标注真实句号', async () => {
    const { text, mode } = await ask({ doc: DOC, question: '材料里关于版本控制的关键点有哪些？' })
    expect(mode).toBe('mock')
    expect(text).toContain('版本控制用于记录文件的历史变更')
    expect(text).toContain('材料第 3 句')
    expect(text).toContain('要点归纳')
  })

  it('问句里的「材料」等套话不会把无关句子顶上来', async () => {
    const { text } = await ask({ doc: DOC, question: '材料里关于版本控制的关键点有哪些？' })
    expect(text).not.toContain('A4 纸')
    expect(text).not.toContain('实验报告')
  })

  it('英文术语忽略大小写且按词边界匹配', async () => {
    const { text } = await ask({ doc: DOC, question: 'httpclient 是什么？' })
    expect(text).toContain('HttpClient 是系统提供的 HTTP 客户端工具')
    expect(text).toContain('材料第 6 句')
  })

  it('材料没有的内容明确回复未涉及，并截断超长问题标题', async () => {
    const longQuestion = `请问${'量子纠缠'.repeat(30)}是什么？`
    const { text } = await ask({ doc: DOC, question: longQuestion })
    expect(text).toContain('材料中未涉及')
    const heading = text.split('\n').find((l) => l.startsWith('问题「'))
    expect(heading.length).toBeLessThan(120)
  })

  it('考点提炼按材料原顺序输出并带出处', async () => {
    const { text } = await ask({ doc: DOC, command: '考点提炼' })
    expect(text).toContain('## 考点提炼 · crm.txt')
    expect(text).toMatch(/\*\*(定义|要点|流程|性能|对比)\*\*/)
    expect(text).toContain('建议复习顺序')
  })

  it('习题生成给出可回溯的题干与参考答案', async () => {
    const { text } = await ask({ doc: DOC, command: '习题生成' })
    expect(text).toContain('## 习题生成 · crm.txt')
    expect(text).toContain('### 第 1 题')
    expect(text).toContain('**参考答案**')
    expect(text).toMatch(/材料第 \d+ 句/)
  })

  it('章节小结与考点提炼同源但改写标题和收尾', async () => {
    const { text } = await ask({ doc: DOC, command: '章节小结' })
    expect(text).toContain('## 章节小结 · crm.txt')
    expect(text).not.toContain('考点提炼')
  })

  it('后台新增的自定义指令也会整理要点，而不是回复未涉及', async () => {
    const { text } = await ask({ doc: DOC, command: '易错点整理' })
    expect(text).toContain('## 易错点整理 · crm.txt')
    expect(text).not.toContain('材料中未涉及')
    expect(text).toMatch(/\*\*(定义|要点|流程|性能|对比)\*\*/)
  })

  it('追问承接：短追问不检索，直接展开上一轮原文与上下文', async () => {
    const lastAnswer = '## 考点提炼 · crm.txt\n\n1. **要点**　版本控制用于记录文件的历史变更，支持多人协作开发。'
    const { text } = await ask({ doc: DOC, question: '再具体讲讲', lastAnswer })
    expect(text).toContain('说得更具体')
    expect(text).toContain('版本控制用于记录文件的历史变更')
    expect(text).toMatch(/材料第 2 句/)
    expect(text).toMatch(/材料第 3 句/)
  })
})

describe('推荐追问', () => {
  const FOLLOW_DOC = {
    text: '时间片轮转是常用的进程调度算法。时间片轮转把处理器时间划分成固定长度的时间片。在时间片轮转中，就绪队列按先来先服务排列。它的优点是响应及时，缺点是上下文切换开销较大。',
  }

  it('优先上一轮回答里出现过的术语，且不切出跨词碎片', () => {
    const lastAnswer = '时间片轮转是常用的进程调度算法，优点是响应及时。'
    const res = suggestFollowUps(FOLLOW_DOC, lastAnswer, 3)
    expect(res.length).toBe(3)
    expect(res.some((q) => q.includes('时间片轮转'))).toBe(true)
    expect(res.some((q) => /时间片轮(?!转)/.test(q))).toBe(false)
    expect(res[0]).toContain('时间片轮转')
  })

  it('不会把「批准」这类动词或「版本控制用」这类残词当成追问术语', () => {
    const lastAnswer = '版本控制用于记录文件的历史变更，配置管理包括版本控制、变更控制和配置审计。'
    const res = suggestFollowUps(DOC, lastAnswer, 3)
    expect(res.length).toBeGreaterThan(0)
    const joined = res.join('')
    expect(joined).not.toContain('批准')
    expect(joined).not.toContain('版本控制用')
    expect(res.some((q) => q.includes('版本控制') || q.includes('配置管理'))).toBe(true)
  })

  it('追问术语不含空格、不会把「变更」「历史变更」切碎', () => {
    const lastAnswer = '材料中提到版本控制用于记录文件的历史变更，支持多人协作开发。变更控制要求所有修改都必须经过评审和批准。'
    const res = suggestFollowUps(DOC, lastAnswer, 6)
    expect(res.length).toBeGreaterThan(0)
    for (const q of res) {
      const m = q.match(/「(.+?)」|^(.+?) 是什么？|材料里关于 (.+?) 的关键点/)
      const term = m && (m[1] || m[2] || m[3])
      if (term) expect(term).not.toMatch(/\s/)
    }
    const joined = res.join('')
    expect(joined).not.toContain('版本控 ')
    expect(joined).not.toContain('历史变 ')
    expect(joined).not.toContain('历史变」')
  })

  it('材料过短或没有可用术语时安全返回', () => {
    expect(suggestFollowUps({ text: '太短了' }, '', 3)).toEqual([])
    const res = suggestFollowUps({ text: '甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥。' }, '', 3)
    expect(Array.isArray(res)).toBe(true)
  })
})

describe('服务端代理与流式输出', () => {
  const sse = (events) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
  const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' },
  })
  const sseResponse = (body) => new Response(body, {
    status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' },
  })
  const agentConfig = { enabled: true, persona: '助教', rules: '只依据材料', temperature: 0.3, maxTokens: 1024, model: 'mock-review-1' }

  it('解析 SSE 增量并上报 usage，请求体带上编号后的材料上下文', async () => {
    const fetchMock = vi.fn(async () => sseResponse(sse([
      { delta: '版本控制' },
      { delta: '用于记录历史变更。' },
      { done: true, usage: { total_tokens: 12 } },
    ])))
    vi.stubGlobal('fetch', fetchMock)

    const doc = { ...DOC, id: 'doc-sse-1' }
    const res = await ask({ doc, question: '版本控制的作用？', apiUrl: '/ai/answer', agentConfig })
    expect(res.text).toBe('版本控制用于记录历史变更。')
    expect(res.mode).toBe('server')
    expect(res.usage).toEqual({ tokens: 12, source: 'reported' })

    const [, init] = fetchMock.mock.calls[0]
    const payload = JSON.parse(init.body)
    expect(payload.stream).toBe(true)
    expect(payload.document.context).toMatch(/第 3 句：版本控制用于记录文件的历史变更/)
    expect(payload.document.sentenceCount).toBe(6)
    expect(payload.agentConfig.rules).toBe('只依据材料')
  })

  it('相同请求第二次命中内存缓存，不再请求服务端', async () => {
    const fetchMock = vi.fn(async () => sseResponse(sse([
      { delta: '缓存测试答案' },
      { done: true, usage: { total_tokens: 8 } },
    ])))
    vi.stubGlobal('fetch', fetchMock)
    const doc = { ...DOC, id: 'doc-cache-1' }

    const first = await ask({ doc, question: '版本控制', apiUrl: '/ai/answer', agentConfig })
    const second = await ask({ doc, question: '版本控制', apiUrl: '/ai/answer', agentConfig })

    expect(first.mode).toBe('server')
    expect(second.mode).toBe('cache')
    expect(second.text).toBe('缓存测试答案')
    expect(second.usage).toEqual({ tokens: 0, source: 'cached' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('兼容只返回 JSON 的自有代理', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ answer: '来自 JSON 代理的回答', usage: { total_tokens: 30 } })))
    const res = await ask({ doc: { ...DOC, id: 'doc-json-1' }, question: '版本控制', apiUrl: '/ai/answer', agentConfig })
    expect(res.text).toBe('来自 JSON 代理的回答')
    expect(res.mode).toBe('server')
    expect(res.usage).toEqual({ tokens: 30, source: 'reported' })
  })

  it('401 不重试，直接回落本地检索并标记为 mock', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: 'unauthorized' }, 401))
    vi.stubGlobal('fetch', fetchMock)
    const res = await ask({ doc: { ...DOC, id: 'doc-401-1' }, question: '版本控制', apiUrl: '/ai/answer', agentConfig })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(res.mode).toBe('mock')
    expect(res.text).toContain('材料第')
  })

  it('5xx 重试一次后仍失败才回落本地检索', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: 'boom' }, 500))
    vi.stubGlobal('fetch', fetchMock)
    const res = await ask({ doc: { ...DOC, id: 'doc-500-1' }, question: '版本控制', apiUrl: '/ai/answer', agentConfig })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(res.mode).toBe('mock')
    expect(res.text).toContain('版本控制用于记录文件的历史变更')
  })

  it('流式输出中途出错时保留已生成部分，不再回落覆盖', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse(sse([{ delta: '已经生成的一半' }, { error: '模型流式输出中断' }]))))
    const it = streamAnswer({ doc: { ...DOC, id: 'doc-partial-1' }, question: '版本控制', apiUrl: '/ai/answer', agentConfig })[Symbol.asyncIterator]()
    const first = await it.next()
    expect(first.value).toBe('已经生成的一半')
    await expect(it.next()).rejects.toThrow('模型流式输出中断')
  })

  it('agentConfig 停用时跳过服务端，直接走本地检索', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const res = await ask({
      doc: { ...DOC, id: 'doc-off-1' }, question: '版本控制', apiUrl: '/ai/answer',
      agentConfig: { ...agentConfig, enabled: false },
    })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(res.mode).toBe('mock')
  })
})

describe('停止生成', () => {
  it('传入已 abort 的 signal 时立即抛 AbortError', async () => {
    const controller = new AbortController()
    controller.abort()
    const it = streamAnswer({ doc: DOC, question: '版本控制', signal: controller.signal })[Symbol.asyncIterator]()
    await expect(it.next()).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('生成途中 abort 会中断后续输出', async () => {
    const controller = new AbortController()
    const it = streamAnswer({ doc: DOC, question: '版本控制', signal: controller.signal })[Symbol.asyncIterator]()
    const first = await it.next()
    expect(first.done).toBe(false)
    controller.abort()
    await expect(it.next()).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('parseFile 与 formatSize', () => {
  const fakeFile = (name, text, size) => ({ name, size: size ?? text.length, text: async () => text })

  it('拒绝不支持的扩展名与超限文件', async () => {
    await expect(parseFile(fakeFile('a.pdf', 'x'.repeat(100)))).rejects.toThrow(/暂不支持/)
    await expect(parseFile(fakeFile('a.txt', 'x'.repeat(100), 3 * 1024 * 1024))).rejects.toThrow(/2 MB/)
  })

  it('拒绝空文件与过短内容，并去除 BOM 与首尾空白', async () => {
    await expect(parseFile(fakeFile('a.txt', '   \n '))).rejects.toThrow(/内容为空/)
    await expect(parseFile(fakeFile('a.txt', '太短了'))).rejects.toThrow(new RegExp(`至少需要 ${MIN_DOCUMENT_CHARACTERS}`))
    const ok = await parseFile(fakeFile('a.txt', `\uFEFF${'有效内容'.repeat(20)}\r\n`))
    expect(ok.text.endsWith('\n')).toBe(false)
    expect(ok.text.startsWith('\uFEFF')).toBe(false)
  })

  it('解析 HTML 时去掉标签与脚本，只保留正文', async () => {
    const html = `<html><head><style>.a{color:red}</style><script>alert(1)</script></head><body><h1>第三章 进程调度</h1><p>时间片轮转是常用的调度算法。</p><p>它把处理器时间划分成固定长度的时间片。</p></body></html>`
    const parsed = await parseFile(fakeFile('notes.html', html))
    expect(parsed.text).toContain('第三章 进程调度')
    expect(parsed.text).toContain('时间片轮转是常用的调度算法')
    expect(parsed.text).not.toContain('<')
    expect(parsed.text).not.toContain('alert')
    expect(parsed.text).not.toContain('color:red')
  })

  it('格式化文件大小', () => {
    expect(formatSize(512)).toBe('512 B')
    expect(formatSize(2048)).toBe('2.0 KB')
    expect(formatSize(1024 * 1024 * 2.5)).toBe('2.5 MB')
  })
})
