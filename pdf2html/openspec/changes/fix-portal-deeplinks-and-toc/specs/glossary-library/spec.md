# glossary-library Specification

## MODIFIED Requirements

### Requirement: 术语深链
术语库 MUST 支持用 URL hash 定位单条术语，且每条术语 MUST 拥有与搜索索引一致的稳定 DOM id。

#### Scenario: 从搜索结果打开术语
- **WHEN** 用户访问 `/glossary/#g-<slug>-<termId>`
- **THEN** 页面渲染完成后滚动到该术语并高亮
- **AND** 术语 id 不存在时停留在列表顶部，不显示错误页

#### Scenario: 构建期 id 一致
- **WHEN** 构建脚本生成 `data/glossary.json` 与 `data/search-index.json`
- **THEN** 同一术语在两个文件中的 id 一致
- **AND** 任一文件都不会出现空 id 或空锚点

#### Scenario: 系列过滤
- **WHEN** 术语页带 `?c=<collectionId>` 打开，目标术语不属于该系列
- **THEN** 页面只展示该系列术语，不因缺失目标而报错
