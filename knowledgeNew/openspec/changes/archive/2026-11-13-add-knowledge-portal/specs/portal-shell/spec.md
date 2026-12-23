# portal-shell Specification

## ADDED Requirements

### Requirement: 书架首页
门户 MUST 提供首页 `/`，展示所有已识别书籍的卡片网格、全局搜索入口、以及通往图谱/方法库/规则库的导航。

#### Scenario: 用户首次访问门户
- **WHEN** 用户访问 `/`
- **THEN** 页面 fetch `/data/manifest.json`
- **AND** 渲染每本书的卡片，包含：封面 SVG、标题、作者、来源类型、主题标签、一句话简介（`lede`）
- **AND** 顶部显示全局搜索框
- **AND** 底部显示 📊 图谱 / 🎯 方法库 / ⚡ 规则库 三个入口

#### Scenario: 用户按标签筛选
- **WHEN** 用户点击侧栏某个主题标签（如"领导力"）
- **THEN** 卡片网格只显示含该标签的书
- **AND** URL 变为 `/?tag=领导力`（可分享）

#### Scenario: 用户点击书卡片
- **WHEN** 用户点击某本书的卡片
- **THEN** 跳转到 `/book/:slug`

#### Scenario: 用户在首页搜索框输入
- **WHEN** 用户在首页搜索框输入"刺猬理念"并回车
- **THEN** 跳转到 `/search?q=刺猬理念`

### Requirement: 全局导航
门户 MUST 在所有页面提供一致的顶部导航，包含首页、图谱、方法库、规则库、搜索五个入口。

#### Scenario: 用户在任意页面点击导航
- **WHEN** 用户在 `/book/good-to-great` 点击顶部"图谱"
- **THEN** 跳转到 `/graph`
- **AND** 导航栏在所有页面视觉一致

### Requirement: 原生 HTML 新标签页打开
门户 MUST 保留每本书的原生 HTML，并通过新标签页方式打开，不复刻其交互。

#### Scenario: 用户点击"打开完整阅读"
- **WHEN** 用户在门面页点击"打开完整阅读"按钮
- **THEN** 浏览器在新标签页打开 `/books/:slug/:slug.html`
- **AND** 门户页面保持原状
- **AND** 原生 HTML 的评估、笔记、导出、主题、引导功能全部可用

#### Scenario: 原生 HTML 的资源完整性
- **WHEN** 构建脚本复制原生 HTML 到 `dist/books/:slug/`
- **THEN** 同时复制 `page.json`（原 HTML 可能引用）
- **AND** 同时复制 `learnkb/` 白名单内的轻量文件
- **AND** 排除 `visual-evidence/`、`full_text.md/txt`、`content-review.json`、`coverage-audit.json` 等大文件

### Requirement: 响应式布局
门户 MUST 在桌面、平板、手机三种视口下可用。

#### Scenario: 手机视口
- **WHEN** 用户在 375px 宽度设备访问首页
- **THEN** 卡片网格变为单列
- **AND** 侧栏筛选折叠为顶部下拉
- **AND** 图谱页面提供简化交互（点击节点看详情，不要求复杂手势）

### Requirement: 统一视觉 token
门户 MUST 使用统一的 CSS token（颜色/字体/间距/圆角/阴影）定义视觉语言，但 MUST NOT 试图复刻或覆盖原生 HTML 的主题。

#### Scenario: 门户页面视觉一致
- **WHEN** 用户访问 `/`、`/book/:slug`、`/graph`、`/search`、`/methods`、`/rules`
- **THEN** 所有页面使用同一套 `tokens.css` 定义的变量
- **AND** 原生 HTML 的视觉与门户明显区分（用户能感知"进了书"）
