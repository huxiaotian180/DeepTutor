# fulltext-reader

## ADDED Requirements

### Requirement: 原文页生成

构建 SHALL 以书目录下是否存在 `full_text.txt` 判定 `hasFullText`，写入 manifest，并只在为真时生成 `/book/:slug/fulltext/index.html`。

#### Scenario: 有原文的书生成页面

- **WHEN** 书目录存在 `full_text.txt`
- **THEN** manifest 中该书 `hasFullText` 为 `true`
- **AND** 构建复制 `full_text.txt` 到 `dist/books/:slug/`
- **AND** 生成 `/book/:slug/fulltext/index.html`

#### Scenario: 没有原文的书不生成

- **WHEN** 书目录不存在 `full_text.txt`
- **THEN** manifest 中 `hasFullText` 为 `false`
- **AND** 不生成原文页，书本页与系统总结页也不显示「原文阅读」入口

### Requirement: 原文内容还原

原文页 MUST 在运行时读取 `/books/:slug/full_text.txt`，按 `\x01` 切段、段内合并硬换行后渲染为段落；页面上 MUST NOT 出现 `\x01` 等控制字符或原有 40 字硬换行。

#### Scenario: 段落还原

- **WHEN** 原文包含 `\x01` 段界
- **THEN** 每个 `\x01` 之前的硬换行文本合并为一个自然段
- **AND** 段内换行被去掉，不额外插入空格
- **AND** 空段不渲染

#### Scenario: 溯源块

- **WHEN** 原文开头存在 `====` + `SOURCE: <文件>` 块
- **THEN** 该块不进入正文
- **AND** 页面顶部以「原文来源」小字展示其中的文件名

#### Scenario: 无段界标记的原始文本

- **WHEN** 原文不含 `\x01`
- **THEN** 退化为按空行分段
- **AND** 仍不展示控制字符

### Requirement: 原文页导航

原文页 SHALL 提供面包屑（首页 / 集合 / 书名 / 原文阅读）、返回书页入口，并在该书存在系统总结时提供「系统总结」互跳；正文最大宽度 720px，窄屏无横向滚动。

#### Scenario: 页面导航

- **WHEN** 用户从书本页进入 `/book/:slug/fulltext/`
- **THEN** 面包屑末级为「原文阅读」
- **AND** 侧栏「← 返回书页」回到 `/book/:slug/`
- **AND** `hasSystematicSummary` 为真时显示「系统总结」链接，点击进入 `/book/:slug/summary/`

#### Scenario: 窄屏阅读

- **WHEN** 视口宽度为 390px 或 320px
- **THEN** 正文单栏显示，不出现横向滚动条
- **AND** 段间距与行高与系统总结正文一致

### Requirement: 加载失败降级

原文读取失败时页面 MUST 显示错误说明与返回书页的链接，不呈现空白页。

#### Scenario: 文件缺失或请求失败

- **WHEN** `full_text.txt` 请求返回非 2xx
- **THEN** 正文区显示加载失败提示
- **AND** 提供「← 返回书页」链接
