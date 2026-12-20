<div align="center">
  <img src="docs/assets/readme-banner.svg" alt="成群结队 Review-AI 项目横幅" width="100%" />
  <br />
  <br />
  <strong>课程资料 × 知识问答 × AI 复习助手</strong>
  <br />
  为课程学习整理思路，让知识查找与复习更顺畅。
  <br />
  <br />
  <a href="#产品概览">产品概览</a> ·
  <a href="#原型体验">原型体验</a> ·
  <a href="#设计文档">设计文档</a> ·
  <a href="#仓库导航">仓库导航</a>
</div>

---

## 产品概览

**Review-AI** 面向大学生课程复习场景，围绕课程资料整理、知识查找与智能问答，探索大语言模型与课程知识库结合的学习体验。

本仓库集中整理系统与数据库设计说明书、UML / ER 图、交互原型 PDF，以及静态页面原型，方便快速了解项目方案与界面流程。

### 学习体验

```mermaid
flowchart LR
    A[课程资料] --> B[整理与沉淀]
    B --> C[知识查找]
    C --> D[AI 问答]
    D --> E[回顾与复习]
```

### 原型页面

| 学生端 | 管理端 |
|---|---|
| 首页与工作台<br>课程问答与回答结果<br>历史记录与响应式页面 | 登录与智能体配置<br>模板与记录管理<br>运行监控 |

## 原型体验

### 墨刀在线原型

> 若从 GitHub 点击后显示 410，请复制完整地址，在新标签页或浏览器地址栏中单独打开。

`https://modao.cc/proto/Ydph54cjtowmfgY2SDAjvm/sharing?view_mode=read_only`

### 静态交互原型

> 若遇到 410，请复制完整地址后单独打开。

`https://pb-ytfvupsvdd2eyizlqbbazbqzcaj34oo2vy33saa.ai.modao.ink/index.html`

## 运行项目

仓库根目录是可运行的前端工程（Vue 3 + Vite），`web/` 保留为早期静态原型。

```bash
# 安装依赖
npm install

# 本地开发（默认 http://localhost:5173）
npm run dev

# 构建静态产物到 dist/
npm run build

# 运行单元测试（Vitest，覆盖检索、追问、Markdown 渲染与本地存储）
npm test

# 预览构建结果（默认 http://localhost:4173）
npm run preview
```

构建产物是纯静态文件，可直接部署到 GitHub Pages / Vercel；路由使用 hash 模式，子目录部署无需额外配置。

### 已实现能力

| 模块 | 状态 | 说明 |
|---|---|---|
| 材料上传 | 已实现 | 拖拽或点击上传 TXT / Markdown / CSV / JSON / HTML（自动去标签），浏览器本地解析；另提供粘贴入口 |
| 考点提炼 | 已实现 | 基于材料原文抽取，按定义 / 流程 / 性能 / 对比归类 |
| 习题生成 | 已实现 | 依据原句出理解题，答案可回溯到具体句子 |
| 知识点答疑 | 已实现 | 问句去噪后提取关键词检索原文（英文忽略大小写、按词边界），命中引用并标注真实句序，未命中明确回复「材料中未涉及」 |
| 流式输出 | 已实现 | 服务端代理支持 SSE 真流式，本地检索逐段输出；带思考态、光标与「停止生成」 |
| 会话体验 | 已实现 | 侧栏按最近活跃排序，支持新建 / 切换 / 重命名 / 删除 / 搜索、复制单条回答、重新生成、回到底部 |
| 会话持久化 | 已实现 | 会话与材料写入浏览器本地存储，刷新不丢；加载时逐字段校验，配额不足时分级精简副本 |
| 结果带走 | 已实现 | 一键复制全文、导出 Markdown |
| 管理后台 | 已实现 | 登录、智能体人设与约束、模型与参数、指令模板增删改、调用记录、额度监控 |
| 响应式 | 已实现 | 桌面 / 平板 / 手机多档断点，会话栏在窄屏转为带遮罩的抽屉 |
| 图标与图表 | 已实现 | 全部内联 SVG，无外部 CDN 请求；品牌标识 AppLogo 统一用于导航 / 登录 / 消息头像，并提供 favicon、apple-touch-icon 与 PWA manifest 图标 |
| 单元测试 | 已实现 | Vitest 71 个用例，CI 在构建前自动运行 `npm test` |

### 第四轮优化记录

**界面（对齐主流 AI 助手的使用习惯）**

- 重做对话页：左侧会话栏（新建、最近活跃排序、悬停重命名/删除、当前材料卡片）、右侧居中对话流、底部悬浮输入框。
- AI 回答改为正文直排 + 下方操作条（复制 / 重新生成），用户提问为右对齐气泡；空对话页提供问候语、材料胶囊与快捷指令卡片。
- 新增思考态动效、停止生成按钮、滚动位置感知（用户往上翻看时不再被强行拉到底部）与「回到底部」按钮、字数提示、移动端抽屉遮罩。
- 首页新增产品对话预览卡片；工作台、历史记录、后台页面统一圆角、阴影与表单焦点样式；补齐 favicon。

**修复的样式问题**

- 会话列表项 `<button>` 被浏览器按内容收缩成小卡片：改为显式 `width: 100%` 的布局容器 + 内部按钮，列表恢复撑满侧栏。
- 工作台上传区图标左偏：`.dropzone-icon` 改为固定尺寸居中容器。
- 监控页 0 值柱状图在基线下方多出 2px 小方块；空会话在侧栏 / 历史页被算成「1 轮」；窄屏顶栏与对话头按钮挤压；后台配置页保存后仍显示「有未保存修改」。

**逻辑与稳定性**

- 检索分句保留原文真实句序（「材料第 N 句」可对回原文），长句按逗号切分不再整句丢弃，支持英文句号、Markdown 标记清理。
- 问句先剔除「材料里 / 关键点 / 有哪些」等套话再提关键词，避免无关句子被顶上来；英文术语忽略大小写并按词边界匹配。
- 推荐追问优先上一轮回答里出现的术语，剔除「批准 / 促进知识共享」这类动词短语与跨词碎片，不再出现「再讲讲 批准」；术语切分不再把「更」当虚词，修复「变更控制」被切碎成「历史变」、以及带空格的半截术语（「版本控」）混进推荐问题的问题。
- 服务端代理：修正系统提示词泄漏「《材料片段》」的问题，引用编号与材料片段一一对应；此前被忽略的管理员「指令约束」`rules`、`maxTokens`、`temperature` 与模型选择现在都会生效；支持 SSE 流式输出与 `stream_options.include_usage`，客户端断开时同步中止上游请求。
- 流式请求支持 `AbortSignal` 停止生成；已输出部分内容时中断不再回落覆盖；401/403 不再无意义重试，5xx 重试一次后回落本地检索并保留内存缓存（3 分钟、最多 40 条）。
- 本地存储：`agentConfig` / 模板 / 调用日志逐字段校验与范围夹取；`createConversation` 复用空草稿避免堆出一串「新会话」；重命名、删除、重新生成、停止生成均记录到调用日志（新增「已停止」状态）。
- 历史记录按最近更新时间排序、排除空白草稿、支持搜索对话内容；删除材料 / 对话 / 模板前统一弹出应用内确认框，并提示会被级联删除的对话数量。
- 安全细节：后台登录 `redirect` 只允许站内 `/admin` 路径；Markdown 渲染补充表格、代码/加粗隔离与链接协议白名单。

**图标细节（第五次小优化）**

- 新增品牌标识 `AppLogo.vue`（圆角方形 + 打开的书页 + 金色星芒），替换原先的文字「R」方块，统一用于顶栏、后台侧栏、登录卡片、对话欢迎页、AI 消息头像与首页预览卡片。
- 图标库补齐常用线性图标（home、file-text、stop、eye / eye-off、lock、user、info、check-circle、alert-circle 等），并修复 `AppIcon` 在 `name` 动态切换时不更新的问题（改为 `computed`）。
- 顶栏导航、后台入口、登录表单（账号 / 密码前缀图标、密码显示切换）、轻提示（成功 / 失败 / 提示各自的图标）接入图标；窄屏下自动隐藏导航图标，避免顶栏拥挤。
- 站点图标体系：`public/favicon.svg`、`favicon.ico`、`apple-touch-icon.png`、`icons/icon-192.png`、`icons/icon-512.png`、`icons/icon-maskable-512.png` 与 `site.webmanifest`，支持添加到主屏幕；所有资源使用相对路径，子目录部署同样有效。

### AI 服务模式

`src/services/api.js` 是适配层，两种模式自动切换：

- **本地检索（默认）**：不配置服务端地址，基于上传材料做抽取与检索，结果随材料变化，零调用成本。
- **服务端代理**：在 `.env.local` 配置 `VITE_ASSISTANT_API_URL`，由服务端代理调用模型。请求体带 `stream: true`，代理返回 `text/event-stream` 时前端逐段解析 `data: {"delta":"..."}`，末尾 `data: {"done":true,"usage":{...}}`；仍兼容只返回 JSON `{ "answer": "...", "usage": { "total_tokens": 123 } }` 的旧代理。代理接收 `command`、`question`、`lastAnswer`、`agentConfig`、`stream` 和带原句编号的材料上下文 `document: { name, context, sentenceCount }`。请求超时或 5xx 会重试一次，之后自动降级到本地检索；成功回答在内存缓存 3 分钟（最多 40 条）。

> `VITE_*` 变量会进入浏览器构建产物，不能放模型密钥。Coze 或其他模型 Token 必须只保存在服务端。配置代理后，相关材料上下文会发送到该服务端。

#### 本地联调：内置 DeepSeek 代理

仓库自带一个只在开发期生效的模型代理，用于本地验证「真模型」路径，无需另起后端：

```bash
cp .env.example .env.local
# 填写 DEEPSEEK_API_KEY，并把 VITE_ASSISTANT_API_URL 设为 /ai/answer
npm run dev
```

此时 `server/ai-proxy.mjs` 接管同源 `/ai/answer`：读取 `DEEPSEEK_API_KEY`，以 `deepseek-flash` 调模型，按 SSE 逐段推送 `{ delta }`，结束时附带 `usage.total_tokens`。密钥只在 Node 进程里，浏览器 Network 面板看不到，`npm run build` 的产物里也搜不到（已验证）。

项目统一使用 **flash 档**模型：单价比 pro 档低、响应更快，复习问答这类短文本足够用，避免答辩演示把额度烧光。云对话页顶部会显示当前来源（服务端 / 缓存 / 本地），便于现场说明。

CI 构建不带 `.env.local`，所以 GitHub Pages 上的站点自动回落本地检索——公开仓库零泄密风险。线上要接真模型，把 `VITE_ASSISTANT_API_URL` 指向自己的服务端代理，密钥放那一侧。

单份材料最多支持 400,000 个字符；会话消息数量和本地存储写入均有上限。浏览器存储空间不足时，应用会优先保留当前材料和较新的会话记录。

### 演示账号

后台地址 `#/admin`，演示账号 `admin` / `admin123`。该账号为前端校验，仅用于原型演示，不具备真实鉴权能力（见《系统设计说明书》8.7 节）。

## 设计文档

### Beta 冲刺材料

- [项目成果汇报 PPT](docs/beta/Review-AI项目成果汇报.pptx)
- [自动化单元测试截图](docs/beta/automation-test-report.png)（测试包提供的运行记录）
- [新增自动化单元测试](tests/automation-unit-tests/)：覆盖路由守卫、代理、确认框和通知。安装依赖后执行 `npm test`。

| 文档 | 内容 |
|---|---|
| [系统设计说明书 PDF](https://github.com/zhenglebing/cheng-qun-jie-dui/raw/refs/heads/main/docs/%E7%B3%BB%E7%BB%9F%E8%AE%BE%E8%AE%A1%E8%AF%B4%E6%98%8E%E4%B9%A6.pdf) | 系统方案与功能设计 |
| [数据库设计说明书 PDF](https://github.com/zhenglebing/cheng-qun-jie-dui/raw/refs/heads/main/docs/%E6%95%B0%E6%8D%AE%E5%BA%93%E8%AE%BE%E8%AE%A1%E8%AF%B4%E6%98%8E%E4%B9%A6.pdf) | 数据模型与数据库设计 |
| [UML / ER 图源文件与预览](docs/uml/) | 用例、活动、时序、协作、类图与 ER 图 |
| [原型 PDF 备份](prototype/) | Review-AI 复习助手交互原型 |

## 仓库导航

```text
.
├── index.html               # 应用入口
├── package.json
├── vite.config.js
├── src/
│   ├── main.js
│   ├── router/              # hash 路由与后台鉴权守卫
│   ├── stores/              # Pinia：材料、会话、配置、调用日志（含单元测试）
│   ├── services/            # AI 适配层（SSE 流式 / JSON 兼容 / 本地检索）与文件解析（含单元测试）
│   ├── components/          # 图标、轻提示、确认弹窗
│   ├── views/               # 前台 4 页 + 后台 5 页
│   ├── utils/               # Markdown 渲染、时间与摘要格式化、轻提示、确认弹窗
│   └── styles/              # tokens / base / components 三层
├── server/
│   └── ai-proxy.mjs         # 仅开发期生效的 DeepSeek 代理（SSE 流式，密钥留在 Node 侧）
├── docs/
│   ├── assets/              # README 横幅
│   ├── uml/                 # UML / ER 源文件与渲染图
│   ├── 系统设计说明书.pdf
│   └── 数据库设计说明书.pdf
├── prototype/               # 原型 PDF 备份
└── web/                     # 早期静态原型（保留备查）
```

---

<div align="center">
  <sub>成群结队 · Review-AI</sub><br />
  <sub>把课程知识整理好，让每一次复习更有方向。</sub>
</div>
