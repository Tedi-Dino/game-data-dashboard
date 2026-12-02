# 设计系统 · Design System（Ant Design 5）

## 色彩体系

仪表盘已全面升级为 **Ant Design 5 Default Light** 浅色简约体系，兼顾高信息密度与柔和舒适的阅读体验；`css/style.css` 中保留 `--amber-*` 兼容别名，取值统一映射至 Ant Design 5 主色拂晓蓝。

### 页面基调

| 角色 | 色值 | 说明 |
|------|------|------|
| 画布背景 | `#f5f5f5` | AntD `colorBgLayout` 浅灰底 |
| 卡片容器 | `#ffffff` + `1px #f0f0f0` 边 | `colorBgContainer` + 轻盈多层投影 |
| 主正文 | `rgba(0, 0, 0, 0.88)` | `colorText` 高对比正文 |
| 次要正文 | `rgba(0, 0, 0, 0.65)` | `colorTextSecondary` 辅助标签 |
| 辅助文字 | `rgba(0, 0, 0, 0.45)` | `colorTextTertiary` 单位与说明 |
| 主强调色 | `#1677ff` / `#4096ff` | AntD 拂晓蓝（主按钮、KPI 主指标、焦点环） |
| 浅蓝激活底 | `#e6f4ff` / `#91caff` | 指标悬停底色、选中筛选条 |
| 语义状态色 | `#52c41a` / `#faad14` / `#ff4d4f` | 进行中（绿）、待玩/警告（金）、放弃/危险（红） |

### 平台系列色板（AntV / AntD 5 BI 规范）

| 平台 | 色值 | 平台 | 色值 |
|------|------|------|------|
| 硬件 | `#8c8c8c` | PlayStation | `#2f54eb` |
| Switch 实体 | `#ff4d4f` | Xbox/MS | `#52c41a` |
| Switch 数字 | `#fa8c16` | App Store | `#13c2c2` |
| Steam | `#1677ff` | Google Play | `#73d13d` |
| Epic | `#595959` | 模拟器 | `#faad14` |
| Uplay | `#722ed1` | Other | `#bfbfbf` |
| GOG | `#eb2f96` | 剧集 | `#f759ab` |

### 图表视觉规则

1. **月度消费与时间统计（第 1 屏）**：堆叠柱状图 + 游戏时长实线（`#1677ff`）+ 剧集时长虚线（`#eb2f96`）+ 半透明合计时长填充区（`rgba(22, 119, 255, 0.08)`），所有折线 `pointRadius: 0`、`pointHoverRadius: 4`；支持「不计硬件」AntD Switch 与「近 12 月 / 近 2 年 / 全部」Segmented 切换。
2. **多维结构分布（第 2 屏）**：通过 AntD Segmented 切换 `消费金额 / 平台时长 / 偏好类型`，采用左环形图（居中总计）+ 右侧 Top 7 横向占比进度榜。
3. **价格-时间性价比分布（第 2 屏）**：散点图右下角保留 `#1677ff` 浅蓝性价比渐变，评分驱动点半径，≥ 8 分高分作品叠加同色光环。
4. **年度消费与投入时长对比（第 2 屏）**：按年份汇总净支出柱状图（`#1677ff`）与投入时长折线（`#faad14`）。
5. **评分分布与平台性价比（第 2 屏）**：Segmented 切换 `评分分布`（≤5 / 6 / 7 / 8 / 9 / 10 / 未评 游戏+剧集堆叠柱）与 `平台成本 ¥/h`（付费游戏单位时间成本横向排行）。

## 桌面双屏整屏翻页与响应式

| 断点 | 布局 |
|------|------|
| `≥ 1280px` | 锁定 `100dvh` 无页面平滑滚动；54px 固定顶栏 + 两屏离散整屏翻页（`#screen-1` 概览要点：`消费总览 / 游戏进度与时长 / 剧集与通关率` 三张大数字 KPI 卡作为视觉主焦点，下方为紧凑矮高的 `月度趋势` 7 列 + `当前动态与状态分布` 5 列；`#screen-2` 深度图表 2×2 等高画布）。左右留白紧凑对称（`28px`），右侧极简无边框页码点置入安全区。支持顶栏 Segmented、右侧圆点、滚轮（防抖 460ms）及 `PageUp/PageDown/↑/↓` 切换。 |
| `< 1280px` | 自然纵向响应式流式布局，隐藏桌面翻页分段器与页码点，保留移动端月度全屏查看按钮。 |
| `≥ 2560px` | 根字号与最大容器宽度放大，适配 4K 屏幕。 |

## 组件与交互

- **弹窗与数据表**：`查看数据详情` 弹窗内置搜索、状态快速筛选 Segmented（全部 / 进行中 / 已通关 / 待玩 / 已放弃）、列排序、详情列展开与分页；全成就行使用静态金色左边框与徽章（无持续动画）。
- **悬浮提示**：KPI Tooltip 与 Chart.js Tooltip 均使用 `position: fixed` 并自动避让视口边缘，避免在双屏 `overflow: hidden` 下被裁剪。
- **权限与安全**：访客保持只读（FAB、Steam 同步按钮及 AI 推荐列隐藏，编辑/删除按钮禁用），表格文本仍可选中复制。
- **可访问性**：保留跳转主内容链接、语义化 `<header>` / `<main>` / `<section>` / `role="dialog"`、键盘可操作指标与排序表头，以及 `prefers-reduced-motion` 降级支持。

### 相关文件

```text
js/config/constants.js     # 平台色（AntV BI 色板）、平台映射、特性开关
js/charts/setup.js         # Chart.js AntD 默认样式、Popover tooltip、分布排行渲染器
js/charts/annual-trends.js # 年度消费与时长对比
js/charts/insights-chart.js# 评分分布与平台 ¥/h 性价比对比
js/ui/screen-pager.js      # PC 端离散双屏翻页控制器
js/ui/highlights.js        # 第 1 屏状态分布条与进行中/高分/待玩动态列表
js/ui/table-utils.js       # 排序/搜索/分页/KPI 筛选纯函数
js/ui/chart-signature.js   # 图表增量刷新签名
css/style.css              # Ant Design 5 Tokens 与全量组件样式
```
