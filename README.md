[English](./README_EN.md)

# 🎮 游戏数据仪表盘

在这里**视奸**我的游戏记录吧：

**在线版（Firebase Blaze / paid-tier 主线）**: [game-data-dashboard.web.app](https://game-data-dashboard.web.app)

> **套餐定位（2026-11-22 起）**：得益于每月 $10 USD 赠金，本项目今后主要使用 **`main` 分支（Blaze 付费版 / paid-tier）** 作为长期主线运行；原 **`free-tier` 分支（Spark 免费版）** 的前端修复与优化已完整迁移至 `main`，`free-tier` 分支仍保留作为无计费备用路线。
> 具体能力差异见下方「付费版与免费版能力对照」。

-----

本项目是一个开源的游戏数据仪表盘，旨在通过数据可视化来量化和分析您的整个游戏生涯。项目从一个纯粹的本地版本发展而来，现在演进到了由 Firebase 驱动的在线版，采用模块化架构，代码清晰易维护。

无论您是追求详尽数据分析的核心玩家，还是只想为自己的游戏收藏简单记个账，这个项目都能满足您的需求。

## 🤖 使用 Codex 协作开发

本项目已经从 Claude Code 迁移到 **Codex** 作为主要 AI 编程协作环境。面向 Codex 的项目约定、架构说明、数据口径和常用命令集中维护在 **[AGENTS.md](AGENTS.md)**。

如果你准备用 Codex 继续修改这个仓库，请优先阅读 `AGENTS.md`；历史上的 `CLAUDE.md` 仅作为迁移前的旧上下文保留，不再作为主要说明文件。

## ✨ 核心功能

- **🔐 Google账号一键登录** — 无需注册，安全便捷地访问您的数据。
- **🔄 数据实时云同步** — 所有记录保存在云端 Firestore，各设备实时同步；个人使用量远低于免费额度。
- **🎭 管理员与只读模式** — 可将自己的账号设为管理员，拥有写入权限；而其他访客则为只读模式，您可以放心地将链接分享给朋友！
- **📊 全方位数据可视化** — 通过 KPI 卡片、环形图、条形图和趋势图，直观展示消费、时间、平台分布、游戏类型偏好等信息。
- **💡 特色探索功能**:
  - **那年今日** — 回顾往年同期的游戏足迹，看看历史上的今天你沉迷于哪款大作。
  - **接下来玩** — 汇总你的待玩清单；管理员还可用 AI 推荐（`main` / Blaze 下默认通过 Cloud Function 调用 DeepSeek，也可在设置中切换本地 Key 直连；访客仅见待玩清单）。
- **⭐ 更精细的数据维度**:
  - **游戏状态** — 精确追踪游戏是"正在玩"、"待玩"、"已通关"还是"已弃坑"。
  - **个人评分** — 为您的游戏打分（1-10分，支持半星），让数据更具个人色彩，并用于AI推荐分析。
  - **🏆 全成就追踪** — 标记已达成100%成就的游戏。Steam 游戏由云端/同步脚本自动检测，其他平台手动标记。数据表中全成就行以金色边框+脉冲动画高亮显示。
- **🎭 剧集追踪** — 除了游戏，还可以追踪您观看的剧集，自动计算观看时长。
- **📥 灵活的导入/导出** — 支持 CSV 格式的数据迁移和备份。

-----

## 💳 付费版（main 主线）与免费版能力对照

`main` 分支默认运行在 **Blaze（paid-tier）**，`free-tier` 分支运行在 **Spark（免费版）**。两条分支共用一套前端源码，能力差异全部收敛到 `js/config/constants.js` 的 `FEATURES` 开关：

| 能力 | Blaze / `main`（当前主线） | Spark / `free-tier`（备用分支） |
| --- | --- | --- |
| 页面托管 / 自定义域名 | ✅ | ✅ |
| Google 登录 | ✅ | ✅ |
| Firestore 实时同步 | ✅ | ✅（50k 读 / 20k 写 每天） |
| 图表、KPI、CSV 导入导出 | ✅ | ✅ |
| Steam 数据同步 | ☁️ 页内一键同步 + 每两天 04:00 Cloud Scheduler 自动同步 | 🖥️ 本机手动运行 `tools/steam_sync/sync.mjs` |
| AI 推荐 | ✨ Firebase AI Logic 直连（`gemini-4-hydrogen`，仅管理员可登录调用） | ✨ Firebase AI Logic 直连（免费配额，无需本地 Key） |
| App Check（人机验证） | ✅ 已开启（reCAPTCHA Enterprise + Firestore 强制 + 云函数重放保护，需访问 Google reCAPTCHA） | ❌ 关闭 |

页面上不会出现不可用入口：管理员登录且 `STEAM_SYNC` 为 `true` 时显示页内同步按钮；AI 推荐面板始终仅对管理员显示，访客只看到占满宽度的待玩清单。

-----

## 🏗️ 项目架构

项目采用模块化架构，零构建、纯原生 JavaScript ES 模块：

```
js/
├── config/
│   ├── firebase.js          # Firebase 初始化（App Check 由开关控制）
│   └── constants.js          # 管理员UID、FEATURES 开关、平台颜色、类型映射
├── core/
│   ├── cache.js              # IndexedDB 缓存，首屏秒开
│   ├── state.js              # 中心化状态管理
│   └── utils.js              # 格式化工具（货币、日期、评分等）
├── services/
│   ├── firestore.js          # Firestore 实时监听、CRUD 操作
│   ├── csv.js                # CSV 导入/导出
│   ├── csv-parse.js          # CSV 解析（纯函数，可单测）
│   ├── steam.js              # Steam 同步入口（Cloud Function 调用 + 状态监听）
│   ├── steam-playtime.js     # Steam 时长增量监听
│   ├── recommendations.js    # AI 推荐（Firebase AI Logic / gemini-4-hydrogen）
│   └── recommendation-parse.js  # 推荐 JSON 解析（纯函数，可单测）
├── charts/
│   ├── setup.js              # Chart.js 配置
│   ├── cost-distribution.js  # 成本分布图
│   ├── time-distribution.js  # 时间分布图
│   ├── game-sort.js          # 游戏排序图
│   ├── game-distribution.js  # 游戏分布图
│   └── monthly-trends.js     # 月度趋势图
├── ui/
│   ├── auth.js               # 登录/权限控制
│   ├── dashboard.js          # KPI 计算与展示
│   ├── modals.js             # 弹窗管理
│   ├── item-form.js          # 添加/编辑表单
│   ├── data-table.js         # 数据表格
│   ├── play-next.js          # AI 推荐弹窗（访客隐藏 AI 栏）
│   ├── fab.js                # 浮动操作按钮
│   ├── csv-handlers.js       # CSV 按钮事件
│   ├── chart-controls.js     # 图表控制
│   └── on-this-day.js        # "那年今日"弹窗
└── main.js                   # 入口文件
```

**数据流**: Firestore `onSnapshot` → `state.js`（单一数据源）→ KPI/图表渲染

-----

## 🎨 设计系统

仪表盘采用**暖低饱和色系**，以 Tailwind Stone 为基底（`#f5f0ed` 背景），Amber 为功能强调色。所有平台色均从品牌原色降饱和 30-40% 并加入暖调，使图表与页面氛围协调统一。

月度趋势折线去除数据点标记，仅保留平滑曲线；散点图右下角以暖琥珀渐变暗示性价比最优方向。完整配色思路及色值对照详见 **[design.md](design.md)**。

-----

## 🧐 数据是如何计算的？

仪表盘中的一些核心图表和指标背后有特定的计算逻辑，了解它们能帮助您更好地解读数据：

- **单位时间价格**
  - **计算公式**: `(购入价格 - 售出价格) / 游玩时长`
  - **说明**: 衡量一款游戏"性价比"的核心指标，计算您在游戏上每花费1元钱能玩多久。在计算**总平均值**时，`免费`或`赠送`来源的游戏会被排除，以避免数据失真。

- **月度消费与时间统计图**
  - **类型**: 复合图表，消费按平台堆叠成柱状图，游玩时长则是一条独立的折线图。
  - **时间分配逻辑**:
    1. 对于已通关且有明确通关日期的游戏：假设游玩过程均匀分布在从`购入日期`到`通关日期`的每一天，总时长平分到这个区间的每个月中。
    2. 对于其他情况（未通关、正在玩、或无通关日期）：**全部游玩时长**归因到`购入日期`所在的月份。

- **未通关游戏价值**
  - **计算公式**: `Σ (所有状态不为 "已通关" 的游戏的实际支出)`
  - **说明**: 统计您所有"坑"起来的游戏的总价值，是"待玩列表"经济价值的直观体现。

- **AI 推荐**
  - **工作流程**: 点击"接下来"时，应用整理您最近通关/在玩的游戏与待玩清单，通过 **Firebase AI Logic**（`gemini-4-hydrogen`）直接生成结构化 JSON 推荐。
  - **安全边界**: 通过单管理员 Firebase Auth（关闭新用户注册）+ App Check（reCAPTCHA Enterprise）保护，无需在前端或云函数保管第三方 AI API Key。

-----

## 📥 关于数据导入

为确保顺利导入，CSV 文件**必须包含表头行**，且**必须包含** `id`, `name`, `type` 三列。每一行的 `id` **必须是独一无二的**。

**标准表头**:
`id,name,type,sort,status,purchaseDate,purchasePrice,from,playTime,passDate,sellDate,sellPrice,rating,fullyCompleted`

**剧集额外字段**: `episodeCount`, `episodeDuration`（每集时长，分钟）

**小贴士:** 想要批量导入数据？最好的方法是先手动添加一条记录，然后**导出CSV**，以此作为导入文件的完美模板！

### Steam API 高手提示

懒得手动输入成百上千个Steam游戏？您可以使用 **Steam Web API** 程序化地获取游戏库列表和游玩时长，整理成符合要求的CSV文件后一键导入，能极大地节省时间！

-----

## 🔧 如何自行部署

**⚠️ 安全提示：** 以下步骤中的代码片段包含了您项目的敏感凭证。**请勿将填写有真实凭证的文件直接上传到公开的 Git 仓库。** Firebase Web API Key 本身可以公开，真正的边界是 `firestore.rules`、管理员 UID、Cloud Functions 鉴权限流以及 App Check（`main` 默认开启 reCAPTCHA Enterprise 人机验证；如目标访问网络无法连接 Google，可按 `docs/free-tier-plan.md` §2.1 关闭）。

1. **创建Firebase项目**: 前往 [Firebase 控制台](https://console.firebase.google.com/) 创建一个项目并关联 Blaze（按量付费）结算账号（`main` 主线使用 Cloud Functions 与 Cloud Scheduler；若只需静态免费版，可切换至 `free-tier` 分支）。

2. **创建Web应用**: 在项目设置中，点击 `</>` 图标创建一个Web应用，并复制生成的 `firebaseConfig` 对象。

3. **启用服务**: 在控制台启用 **Firestore Database**、**Authentication**（启用 **Google** 登录提供商）、**Cloud Functions** 与 **Cloud Scheduler**。

4. **配置代码与密钥**:
   - 打开 `js/config/firebase.js`，将第2步复制的 `firebaseConfig` 粘贴到对应位置。
   - 在 Firebase CLI 配置云函数所需的 Steam API Key Secret：
     ```bash
     firebase functions:secrets:set STEAM_API_KEY
     ```
   - 如需 AI 推荐功能，在 Firebase 控制台 **AI Logic** 开启 **Gemini Developer API** 与 **Authenticated-users mode**（并建议关闭 Authentication 新用户注册，仅保留管理员账号）。

5. **成为管理员**:
   1. 部署或在本地打开应用，使用您的Google账号**登录一次**。
   2. 回到 Firebase 控制台的 `Authentication -> Users` 页面，找到您的账号并复制其 `UID`。
   3. 将复制的 `UID` 同步填入 `js/config/constants.js`、`functions/index.js`（`ADMIN_UIDS`）和 `firestore.rules`。

6. **部署**: 使用 Firebase CLI 部署前端与云函数（`main` 分支的 `firebase.json` 已包含 `functions` 段）：
   ```bash
   firebase deploy --only hosting,functions   # 日常发布（Blaze 主线）
   firebase deploy --only hosting             # 仅更新前端
   firebase deploy --only firestore:rules     # 显式更新安全规则
   ```

   > ⚠️ `firebase.json` 把 `firestore.rules` 也纳入了部署，裸跑 `firebase deploy`
   > 会用仓库里的规则覆盖线上安全规则。改规则时请显式执行
   > `firebase deploy --only firestore:rules`。

   > ℹ️ 管理员 UID 在三处必须保持一致：`firestore.rules`、
   > `functions/index.js`、`js/config/constants.js`。
   > 运行 `node --test tools/tests/*.mjs` 可自动校验。

7. **Steam 自动同步**:
   - 在 `main`（Blaze）下，`scheduledSteamSync` 会于每两天 **04:00 (Asia/Shanghai)** 自动运行，管理员也可点击页头同步按钮手动触发 `syncSteamData`。如之前在本机配置过任务计划程序，请停用本地任务以避免重复写入。
   - 若切换到 `free-tier`（Spark）备用分支，则改用本机脚本 `node tools/steam_sync/sync.mjs --apply` 同步（详见 `docs/free-tier-plan.md`）。

-----

## ❗ 关于项目来历

**郑重声明：代码不是我写的！**

本项目最初由 **Google Gemini 2.5 Pro** 的网页端 Canvas 功能生成，是一个约 1700 行的单页 HTML 文件——所有逻辑、样式、结构全塞在一个文件里。能跑，但维护起来是一场灾难。

随后，**MIMO V2.5 Pro** 和 **DeepSeek V4 Pro** 接手，将单文件拆分为模块化架构（32 个文件，~3900 行），持续新增功能、修复 bug、优化体验。现在，项目的日常开发协作已经迁移到 **Codex**，并通过 `AGENTS.md` 记录给 AI agent 的工作说明。

> Co-Developed by Tedi-Dino, Gemini, MIMO, DeepSeek & Codex ❤️

我本人对编程一窍不通，纯粹是出于兴趣，提供了一个想法和不断调试的耐心。

因此，如果代码有任何bug、安全漏洞或改进建议，请不要问我...**去问AI吧！**
