# inline-reader Specification

## Purpose

定义门户内联阅读页 `/book/:slug/read/` 的契约：单元正文渲染、章内/章间导航、溯源与跨层出口、数据请求边界（只加载当前单元而非整本），以及异步渲染后的锚点定位。阅读页是「发现 → 阅读」闭环的落点，不承担内容索引职责。
## Requirements
### Requirement: 阅读页路由

门户 MUST 提供 `/book/:slug/read/` 路由，在门户内渲染该书的单元正文，MUST NOT 依赖原生 `<book>.html`。

单元由 URL hash 定位：`/book/:slug/read/#u05`。

#### Scenario: 进入阅读页无 hash
- **WHEN** 用户访问 `/book/good-to-great/read/`
- **THEN** 渲染该书第一个单元（按 units.json 中的顺序）
- **AND** 侧栏目录高亮第一个单元

#### Scenario: hash 直达
- **WHEN** 用户访问 `/book/good-to-great/read/#u05`
- **THEN** 直接渲染并滚动到 u05 单元
- **AND** 侧栏目录高亮 u05
- **AND** 页面标题更新为 `<单元标题> · <书名> · 知识库门户`

#### Scenario: 非法单元 id
- **WHEN** 用户访问 `/book/good-to-great/read/#u99`（该书无 u99）
- **THEN** 回退渲染第一个单元
- **AND** 显示一次性提示"未找到单元 u99，已显示首个单元"，不抛错

#### Scenario: 未知 slug
- **WHEN** 用户访问 `/book/does-not-exist/read/`
- **THEN** 显示"未找到这本书"并提供返回书架链接

#### Scenario: 精简包无单元正文
- **WHEN** 用户访问 `/book/ai-career-competition/read/`（该书无 `learnkb/units/`）
- **THEN** 显示"该学习包为精简版，未包含单元正文"
- **AND** 提供"打开完整阅读"按钮指向原生 HTML

### Requirement: 单元正文渲染

阅读页 MUST 按需 fetch `/books/:slug/:base.learnkb/units/<unitId>.md`，用 marked 渲染为 HTML，并在内存中缓存已访问单元。

#### Scenario: 首次渲染单元
- **WHEN** 用户打开某个单元
- **THEN** fetch 该单元的 md 文件
- **AND** 用 marked 渲染，正文包含该 md 的全部 H2 段落
- **AND** 单元标题取自 md 的一级标题（H1）

#### Scenario: 已访问单元不重复请求
- **WHEN** 用户从 u05 切到 u06 再切回 u05
- **THEN** 不发起第二次网络请求，直接使用缓存内容

#### Scenario: 相邻单元预取
- **WHEN** 当前单元渲染完成且浏览器空闲
- **THEN** 预取前后相邻单元的 md
- **AND** 预取失败不产生可见错误，不影响当前单元

#### Scenario: 单元加载失败
- **WHEN** md 文件 404 或网络失败
- **THEN** 正文区显示"该单元正文加载失败"与重试按钮
- **AND** 侧栏目录、上一章/下一章仍可用

### Requirement: 单元导航

阅读页 MUST 提供三层导航：全书单元侧栏、单元内段落导航、上一章/下一章。

#### Scenario: 侧栏目录
- **WHEN** 阅读页渲染完成
- **THEN** 侧栏列出本书全部单元（序号 + 标题）
- **AND** 当前单元高亮
- **AND** 点击任一项切换单元并更新 hash，不整页刷新

#### Scenario: 段落导航
- **WHEN** 某个单元渲染完成
- **THEN** 正文上方提供该单元 H2 段落的锚点导航
- **AND** 点击段落项滚动到对应段位

#### Scenario: 上一章/下一章
- **WHEN** 用户在第一个单元
- **THEN** "上一章"禁用，"下一章"指向第二个单元
- **WHEN** 用户在最后一个单元
- **THEN** "下一章"禁用，"上一章"可用

#### Scenario: 移动端
- **WHEN** 视口宽度 < 768px
- **THEN** 侧栏目录折叠为下拉选择器
- **AND** 正文单列铺满，不出现横向滚动

### Requirement: 溯源与跨层出口

阅读页 MUST 展示单元的证据出处，并提供返回门面页与打开原生 HTML 的出口。

#### Scenario: 原文范围展示
- **WHEN** 单元渲染完成
- **THEN** 正文末尾展示该单元 md 中"原文范围 / Source Range"段的内容
- **AND** 该段不重复出现在正文中部

#### Scenario: 出口链接
- **WHEN** 单元渲染完成
- **THEN** 提供"返回门面页"链接指向 `/book/:slug/`
- **AND** 提供"打开完整阅读"链接指向原生 HTML，`target="_blank"` `rel="noopener"`
- **AND** 提供"复制本单元链接"按钮，复制当前带 hash 的绝对 URL

### Requirement: 阅读页数据契约

阅读页 MUST 只使用 `/data/units.json` 的单书切片与当前单元 md，MUST NOT 加载 `graph.json` 或 `<book>.page.json`。

#### Scenario: 首屏请求清单
- **WHEN** 用户打开任一阅读页
- **THEN** 首屏请求为：`/data/manifest.json`、`/data/units.json`、`reader.css`、`read.js`、当前单元 md
- **AND** 不请求 `graph.json`（约 1.65MB）与 `page.json`（最大约 1.1MB）

#### Scenario: 精简包容错
- **WHEN** `units.json` 中该书条目缺失
- **THEN** 阅读页按"精简包无单元正文"处理，不抛错

### Requirement: 渲染后锚点定位

阅读页与门面页 MUST 在内容插入 DOM 之后执行 hash 定位；MUST NOT 依赖浏览器原生锚点滚动。

#### Scenario: 搜索结果直达单元
- **WHEN** 用户从搜索页点击一条 unit 结果，跳转 `/book/:slug/read/#u07`
- **THEN** 页面渲染完成时滚动的目标位置是 u07 正文顶部
- **AND** 用户不会停在页面顶部

#### Scenario: 门面页锚点直达
- **WHEN** 用户访问 `/book/:slug/#glossary-刺猬理念`
- **THEN** 门面页渲染完成后滚动到该术语条目
- **AND** 该条目有可见的高亮反馈

#### Scenario: hash 指向不存在的锚点
- **WHEN** hash 在渲染后仍无对应元素
- **THEN** 停留在页面顶部，不报错、不跳动

