# glossary-library Specification

## ADDED Requirements

### Requirement: 术语库页面
门户 MUST 提供 `/glossary` 路由，按讲分组展示当前所有书的术语，并支持按术语名与定义搜索。

#### Scenario: 用户访问术语库
- **WHEN** 用户访问 `/glossary`
- **THEN** 页面 fetch `/data/glossary.json`
- **AND** 按书的 manifest 顺序、再按 `contentUnits` 的讲顺序渲染分组
- **AND** 每个分组标题包含讲标题与术语数量
- **AND** 每条术语至少显示术语名与定义

#### Scenario: 搜索术语
- **WHEN** 用户在搜索框输入关键词
- **THEN** 过滤术语名或定义包含该关键词的条目
- **AND** 显示命中数量；命中的术语自动展开
- **AND** 无命中时显示空状态，不保留空分组

#### Scenario: 展开术语详情
- **WHEN** 用户点击一条术语
- **THEN** 展开显示完整定义、出处、关联方法与相关规则
- **AND** 再次点击收起；键盘 Enter / Space 同样可切换

### Requirement: 术语反查
每条术语 MUST 展示关联方法与相关规则，并区分「直接引用 / 同讲」与「方法相关 / 同讲规则」。

#### Scenario: 直接引用方法
- **WHEN** 某方法的 `links.terms` 包含该术语 id
- **THEN** 该方法出现在术语详情的「关联方法」中，标记为「直接引用」
- **AND** 点击跳转到 `/methods/?m=<slug>::<methodId>` 并展开该方法

#### Scenario: 同讲方法兜底
- **WHEN** 某方法所属单元在术语的 `units[]` 中，且该方法未被标记为直接引用
- **THEN** 该方法出现在「关联方法」中，标记为「同讲方法」
- **AND** 同一方法不得同时出现两条记录

#### Scenario: 规则反查
- **WHEN** 术语的关联方法携带 `links.rules`
- **THEN** 这些规则出现在「相关规则」中，标记为「方法相关」
- **AND** 术语所属单元的其余规则以「同讲规则」补充，且与「方法相关」去重
- **AND** 点击规则跳转到 `/rules/?id=<slug>::<ruleId>` 并定位到该条

#### Scenario: 无关联
- **WHEN** 某术语既没有直接引用方法，也没有任何规则
- **THEN** 对应区块显示行内说明，不留空白容器或报错

### Requirement: 术语深链
术语库 MUST 支持用 URL 参数定位单条术语，并与搜索状态互不干扰。

#### Scenario: 从外部打开术语
- **WHEN** 用户访问 `/glossary/?t=<slug>::<termId>`
- **THEN** 页面展开该术语并滚动到可见位置
- **AND** 术语 id 不存在时回落到普通列表，不显示错误页

#### Scenario: 输入搜索解除定位
- **WHEN** 用户在带 `t` 参数的页面上修改搜索词
- **THEN** 清除单条定位，按关键词展示结果
