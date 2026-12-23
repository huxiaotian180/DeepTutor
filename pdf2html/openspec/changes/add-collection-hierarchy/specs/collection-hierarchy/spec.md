# collection-hierarchy Specification

## ADDED Requirements

### Requirement: 一级集合配置

门户 MUST 从 `portal/collections/*.json` 读取一级集合，每个文件定义一个一级，支持 `id / order / title / eyebrow / subtitle / lede / thesis / tags / cover / books` 字段。

#### Scenario: 读取配置

- **WHEN** 构建脚本启动
- **THEN** 读取 `portal/collections/` 下全部 JSON 文件
- **AND** 集合按 `order` 升序、`id` 字典序稳定排序
- **AND** 每个集合的 `books` 为二级 slug 数组，数组顺序即集合页展示顺序

#### Scenario: 归属唯一

- **WHEN** 同一 slug 出现在两个集合的 `books` 中
- **THEN** 构建 MUST 失败，并指出冲突的集合 id 与 slug
- **AND** MUST NOT 产出部分构建结果

#### Scenario: 引用不存在

- **WHEN** `books` 含不存在的 slug
- **THEN** 构建 MUST 失败并列出缺失 slug

#### Scenario: 未归属兜底

- **WHEN** 存在未被任何集合引用的书
- **THEN** 构建 MUST 将其归入自动生成的「未分组」集合
- **AND** 该集合仅在确有未归属书时出现，排在所有显式集合之后

#### Scenario: 空集合

- **WHEN** 某集合没有任何有效二级
- **THEN** 该集合 MUST NOT 进入 manifest，也不生成集合页
- **AND** 构建摘要输出被跳过的集合 id

### Requirement: 一级集合页

门户 MUST 提供 `/c/:id/` 路由，渲染一级的封面、配置文案与所属二级列表。

#### Scenario: 渲染集合页

- **WHEN** 用户访问 `/c/leadership/`
- **THEN** 页面 fetch `/data/manifest.json` 并定位集合
- **AND** 渲染封面、`eyebrow / title / subtitle / lede / thesis / tags`
- **AND** 渲染二级卡片列表，每张卡包含封面、标题、单元数与 `lede`
- **AND** 文案缺省时隐藏对应元素，不使用占位符

#### Scenario: 进入二级

- **WHEN** 用户点击二级卡片
- **THEN** 跳转到 `/book/:slug/`

#### Scenario: 未知集合

- **WHEN** 用户访问 `/c/does-not-exist/`
- **THEN** 页面显示未找到该集合
- **AND** 提供返回首页的链接

#### Scenario: 只有一个一级

- **WHEN** 全站只有一个有效集合
- **THEN** 首页仍展示该集合卡片
- **AND** 点击仍进入 `/c/:id/`，不自动跳过集合页

### Requirement: 层级面包屑

二级门面页、阅读页与系统总结页 MUST 显示「首页 / 一级 / 二级」面包屑，二级页的返回入口 MUST 指向所属集合页。

#### Scenario: 二级页面包屑

- **WHEN** 用户访问 `/book/he-leadership-key-work/`
- **THEN** 面包屑首项链接 `/`，中间项链接 `/c/leadership/`，末项为当前二级标题
- **AND** 返回链接指向 `/c/leadership/`，不再指向首页

#### Scenario: 单元与总结页

- **WHEN** 用户访问阅读页或系统总结页
- **THEN** 面包屑保持同一路径
- **AND** 末项为当前单元或「系统总结」

#### Scenario: 未分组

- **WHEN** 二级属于「未分组」集合
- **THEN** 面包屑中间项显示「未分组」并链接到 `/c/ungrouped/`

#### Scenario: 归属缺失

- **WHEN** 二级拿不到 `collectionId`
- **THEN** 面包屑省略一级，返回链接回首页
- **AND** 页面其余部分正常渲染

### Requirement: 一级作用域

术语库、方法库、规则库、自检、图谱与搜索 MUST 支持一级作用域，默认只展示当前一级内的书。本能力生效后，既有需求中的「所有书」MUST 解释为「当前一级内的所有书」。

#### Scenario: 从二级进入发现层

- **WHEN** 用户在二级页点击「术语库」
- **THEN** 跳转到 `/glossary/?c=<collectionId>`
- **AND** 页面只展示该一级内的术语

#### Scenario: 切换一级

- **WHEN** 全站存在两个及以上一级
- **THEN** 发现层顶部显示一级标签
- **AND** 切换后 URL 的 `c` 参数与列表同步更新

#### Scenario: 缺失或非法参数

- **WHEN** 用户访问 `/methods/` 且未带 `c`，或 `c` 指向不存在的集合
- **THEN** 页面 MUST 回退到排序后的第一个一级
- **AND** MUST NOT 展示其他一级的内容

#### Scenario: 首页搜索

- **WHEN** 用户在首页执行搜索
- **THEN** 搜索范围为全局
- **AND** 结果 MUST 按一级分组展示，并可定位回所属一级与二级

#### Scenario: 跨书连接

- **WHEN** 二级页渲染「与其他书的连接」
- **THEN** 只展示同一一级内的书
- **AND** 跨一级的边 MUST NOT 出现在门面页或图谱页
