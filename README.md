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

# 预览构建结果（默认 http://localhost:4173）
npm run preview
```

构建产物是纯静态文件，可直接部署到 GitHub Pages / Vercel；路由使用 hash 模式，子目录部署无需额外配置。

### 已实现能力

| 模块 | 状态 | 说明 |
|---|---|---|
| 材料上传 | 已实现 | 拖拽或点击上传 TXT / Markdown / CSV / JSON，浏览器本地解析；另提供粘贴入口 |
| 考点提炼 | 已实现 | 基于材料原文抽取，按定义 / 流程 / 性能 / 对比归类 |
| 习题生成 | 已实现 | 依据原句出理解题，答案可回溯到具体句子 |
| 知识点答疑 | 已实现 | 关键词滑窗检索原文，命中则引用并标注句序，未命中明确回复「材料中未涉及」 |
| 流式输出 | 已实现 | 逐段返回，带光标；生成过程可滚动查看 |
| 会话持久化 | 已实现 | 会话与材料写入浏览器本地存储，刷新不丢；带 schema 版本号与配额兜底 |
| 结果带走 | 已实现 | 一键复制全文、导出 Markdown |
| 管理后台 | 已实现 | 登录、智能体人设与参数、指令模板增删改、调用记录、额度监控 |
| 响应式 | 已实现 | 三档断点（≥1200 / 768–1199 / <768），会话栏在窄屏转为抽屉 |
| 图标与图表 | 已实现 | 全部内联 SVG，无外部 CDN 请求，断网可正常演示 |

### AI 服务模式

`src/services/api.js` 是适配层，两种模式自动切换：

- **本地模拟**（默认）：不配置服务端地址，基于上传材料做抽取与检索，结果随材料变化，零调用成本。
- **服务端代理**：在 `.env.local` 配置 `VITE_ASSISTANT_API_URL`，由服务端代理调用模型；请求超时或失败时重试一次，之后自动降级到本地模拟。成功回答会在内存缓存 3 分钟（最多 40 条），代理接收 `command`、`question`、`lastAnswer`、`agentConfig` 和精简后的材料上下文，并返回 `{ "answer": "...", "usage": { "total_tokens": 123 } }`；`usage` 可省略，此时前端按回答长度估算。

> `VITE_*` 变量会进入浏览器构建产物，不能放模型密钥。Coze 或其他模型 Token 必须只保存在服务端。配置代理后，相关材料上下文会发送到该服务端。

#### 本地联调：内置 DeepSeek 代理

仓库自带一个只在开发期生效的模型代理，用于本地验证「真模型」路径，无需另起后端：

```bash
cp .env.example .env.local
# 填写 DEEPSEEK_API_KEY，并把 VITE_ASSISTANT_API_URL 设为 /ai/answer
npm run dev
```

此时 `server/ai-proxy.mjs` 接管同源 `/ai/answer`：读取 `DEEPSEEK_API_KEY`，以 `deepseek-flash` 调模型，返回 `{ answer, usage }`。密钥只在 Node 进程里，浏览器 Network 面板看不到，`npm run build` 的产物里也搜不到（已验证）。

项目统一使用 **flash 档**模型：单价比 pro 档低、响应更快，复习问答这类短文本足够用，避免答辩演示把额度烧光。云对话页顶部会显示当前来源（服务端 / 缓存 / 本地），便于现场说明。

CI 构建不带 `.env.local`，所以 GitHub Pages 上的站点自动回落本地检索——公开仓库零泄密风险。线上要接真模型，把 `VITE_ASSISTANT_API_URL` 指向自己的服务端代理，密钥放那一侧。

单份材料最多支持 400,000 个字符；会话消息数量和本地存储写入均有上限。浏览器存储空间不足时，应用会优先保留当前材料和较新的会话记录。

### 演示账号

后台地址 `#/admin`，演示账号 `admin` / `admin123`。该账号为前端校验，仅用于原型演示，不具备真实鉴权能力（见《系统设计说明书》8.7 节）。

## 设计文档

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
│   ├── stores/              # Pinia：材料、会话、配置、调用日志
│   ├── services/            # AI 适配层（服务端代理 / 本地模拟）与文件解析
│   ├── components/          # 顶栏、图标、提示
│   ├── views/               # 前台 4 页 + 后台 5 页
│   ├── utils/               # Markdown 渲染、轻提示
│   └── styles/              # tokens / base / components 三层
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
