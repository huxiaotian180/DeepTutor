# content-manifest Specification

## MODIFIED Requirements

### Requirement: 生成全文搜索索引
构建脚本 MUST 索引每本书的 `units/*.md`、`glossary.md`、`methodology.md`，输出 `dist/data/search-index.json`，MUST NOT 索引 `full_text.md/txt`。可定位到页内条目的结果 MUST 携带有效 `anchor`。

#### Scenario: 索引条目
- **WHEN** 构建脚本处理完一本书
- **THEN** `search-index.json` 包含若干条目，每条：`{ id, book, type: "unit"|"glossary"|"methodology", title, body, anchor }`

#### Scenario: 术语条目带锚点
- **WHEN** 构建脚本为 glossary 条目生成索引
- **THEN** 每条术语在 `data/glossary.json` 中拥有稳定 `id`
- **AND** 搜索条目的 `anchor` 为 `g-<slug>-<id>`，与术语页渲染的 DOM id 完全一致
- **AND** 术语页不因条目缺失 id 而只能落到页面顶部

#### Scenario: 核心模型条目命名
- **WHEN** 构建脚本为 methodology 条目生成索引
- **THEN** `title` 为「核心模型」，与全站文案一致
- **AND** `anchor` 仍为 `methodology`

#### Scenario: 排除大文件
- **WHEN** 构建脚本遇到 `full_text.md`、`full_text.txt`、`visual-evidence/`
- **THEN** 跳过，不加入索引
