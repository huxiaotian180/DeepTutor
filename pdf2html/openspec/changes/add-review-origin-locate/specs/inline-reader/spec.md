# inline-reader Specification

## ADDED Requirements

### Requirement: 文本锚点深链定位与高亮

阅读页 MUST 支持 `#<unitId>@q<encodeURIComponent(片段)>` 深链：渲染单元后按文本定位片段并高亮。

- 解析顺序 MUST 为 `@q` 优先、`@p` 次之，旧 `#u01` / `#u01@p64` 行为 MUST NOT 改变
- 匹配 MUST 忽略空白，允许片段跨行内标签
- 命中后 MUST 用 `<mark class="locate-hit">` 包裹，并滚动到可视区中部
- 高亮 MUST 在约 1.8 秒后淡出
- 匹配不到时 MUST 停在单元顶部并提示，MUST NOT 跳错位置

#### Scenario: 深链命中并高亮
- **WHEN** 打开 `/book/<slug>/read/#u03@q<encoded>` 且片段在 u03 正文中存在
- **THEN** 页面滚动到该片段
- **AND** 片段被 `<mark class="locate-hit">` 包裹

#### Scenario: 片段跨行内标签
- **WHEN** 片段在 md 中被 `**` / `*` 等行内标记切开
- **THEN** 渲染后仍能命中，并产生一个或多个连续的 `<mark>`

#### Scenario: 匹配失败回退
- **WHEN** 片段在单元正文中不存在
- **THEN** 页面停在单元顶部
- **AND** 出现「未定位到原文片段」提示

#### Scenario: 旧深链兼容
- **WHEN** 打开 `/book/<slug>/read/#u05@p64`
- **THEN** 仍按原逻辑打开证据抽屉并定位该页
- **AND** 不触发文本锚点逻辑
