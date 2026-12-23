# Methodology Map Specification

## ADDED Requirements

### Requirement: 独立路由与导航入口

门户 MUST 提供路由 `/methodology/`，并在全站顶部导航的「图谱」之后、「方法库」之前提供「方法论」入口。该路由与 `/graph/`、`/methods/` 行为互不影响。

#### Scenario: 导航顺序
- **WHEN** 打开任意门户页面
- **THEN** 顶部导航依次为「书架 / 路线 / 自检 / 图谱 / 方法论 / 方法库 / 规则库 / 搜索」

#### Scenario: 进入页面
- **WHEN** 点击导航「方法论」
- **THEN** 进入 `/methodology/`，默认展示索引中的第一本书的方法论图

#### Scenario: 既有能力不受影响
- **WHEN** 访问 `/graph/`、`/methods/`、`/paths/`
- **THEN** 这些页面的行为与本次变更前一致

### Requirement: 一次一本书的切换

页面 MUST 顶部以书签 tab 列出全部可用书籍，同一时刻只渲染一本书的图。切换 MUST 先销毁上一张图再挂载新图，不得残留监听器。tab MUST 显示该书 `structure` 的中文类型与节点数。

#### Scenario: 切换书
- **WHEN** 在 tab 上从「AI 重塑商业10讲」切到「从优秀到卓越」
- **THEN** 画布替换为新书的图，标题与节点/边数与新书一致，旧的 `ResizeObserver` 与动画监听已释放

#### Scenario: 重复切换不泄漏
- **WHEN** 连续在 9 本书之间切换 3 轮
- **THEN** 画布上始终只有一张图，无重叠、无逐轮变慢的动画

#### Scenario: tab 元信息
- **WHEN** 观察任一 tab
- **THEN** 第一行是书名（过长省略、悬停显示全名），第二行是「层级型 · 14 节点」这样的类型与规模标记

#### Scenario: 类型映射
- **WHEN** 书的 `structure` 为 `process` / `hierarchy` / `decision_tree` / `causal`
- **THEN** 分别显示为「流程型」「层级型」「决策树」「因果型」；未知取值原样显示不报错

### Requirement: 渲染保真

图 MUST 由原书渲染器的本地快照渲染，保留布局分组、边路由与边标签、缩放、适合宽度、查看全图、方向演示、全屏这些能力。快照 MUST 在文件头记录来源位置与指纹，构建时 MUST 校验 9 本书对应区间的指纹并在不一致时告警。

#### Scenario: 工具条完整
- **WHEN** 图渲染完成
- **THEN** 工具条包含缩小、当前缩放比、放大、适合宽度、查看全图、方向演示、全屏

#### Scenario: 布局与原书一致
- **WHEN** 打开「AI 重塑商业10讲」
- **THEN** 14 个节点按层级分列排布、13 条边带「包含/属于」等标签，与原书「04 行动规则 → 方法论关系图」一致

#### Scenario: 指纹校验
- **WHEN** 运行构建，且某本书的渲染器区间与原快照指纹不同
- **THEN** 构建输出警告指出该书，但不中断构建

### Requirement: 视觉与门户一致

页面 MUST 不引入原书的偏绿色板，全部 `--dg-*` 变量 MUST 映射到门户 `tokens.css` 的 token，并保持「材料依据 / 整合推断 / 反馈回路」三类连线的语义区分。

#### Scenario: 连线三态
- **WHEN** 观察图中连线
- **THEN** 材料依据为门户强调色实线，整合推断与反馈回路为门户信号色（虚线/实线区分），图例三项与线色一致

#### Scenario: 无原书色残留
- **WHEN** 在图页检查计算样式
- **THEN** 不存在原书的绿系色值（如 `#3c6a60`、`#f4f3ed`、`#253d41`），卡片与文字取自门户 token

#### Scenario: 悬停气泡与页面同源
- **WHEN** 鼠标悬停在图中卡片或连线上
- **THEN** 气泡使用门户的卡面、边框与阴影 token（无原书玻璃拟态硬编码），且因气泡挂在 `document.body` 下，`--dg-*` 变量定义在 `:root`

### Requirement: 节点详情与跳转

点击节点 MUST 在详情区展示该节点的说明段落；节点关联的决策规则 MUST 就地以可折叠区展示（不跳转规则库）；节点关联的单元 MUST 提供跳转到 `/book/<slug>/read/#<unitId>` 的入口。

#### Scenario: 四段说明
- **WHEN** 点击任一带内容的节点
- **THEN** 详情区显示「已知条件 / 具体怎么做 / 会得到什么 / 怎么确认」四段（词条随书的方法论类型调整），并显示所属部分与角色标记

#### Scenario: 关联行动规则就地展开
- **WHEN** 点击该节点关联规则折叠区
- **THEN** 就地展开该节点引用的每条决策规则，显示「何时 / 怎么做 / 为什么 / 出处」，不发生页面跳转

#### Scenario: 跳章节
- **WHEN** 点击详情区的章节入口
- **THEN** 跳到 `/book/<slug>/read/#<unitId>`，阅读页定位到该单元

#### Scenario: 推断标注
- **WHEN** 节点 `evidence` 为 `inference`
- **THEN** 详情区标注该节点是根据材料作出的推断，而非原文直接结论

#### Scenario: 边详情
- **WHEN** 点击一条边
- **THEN** 详情区显示该边的条件、交接方式、理由与出处

### Requirement: 数据契约与按书加载

构建 MUST 按书产出一份方法论数据，并额外产出一份索引；页面 MUST 按需加载单本数据而非一次加载全部。单本数据 MUST 包含该方法论节点与边，以及渲染详情所需的三张映射表（单元、规则、名称）。

#### Scenario: 索引可用
- **WHEN** 页面初始化
- **THEN** 只请求索引文件即可完成 tab 渲染，不请求任何单本数据

#### Scenario: 懒加载
- **WHEN** 切换到某本书
- **THEN** 仅请求该书这一份数据；再次切回已加载过的书不再发起请求

#### Scenario: 引用可解析
- **WHEN** 某节点的关联规则 id 在当前书数据中不存在
- **THEN** 该条被跳过，其余照常渲染，且不抛错

#### Scenario: 数据完整性
- **WHEN** 运行构建
- **THEN** 9 本书全部产出数据文件，索引中记录各自的节点数、边数与方法论类型

### Requirement: 降级与容错

当某本书缺少方法论数据，或 URL 携带的书标识非法时，页面 MUST 降级而不是报错或空白。

#### Scenario: 书无方法论
- **WHEN** 某本书的 `available` 为 false
- **THEN** 其 tab 置灰并标注「暂无方法论图」，点击不改变当前图

#### Scenario: 非法 slug
- **WHEN** 访问 `/methodology/?slug=not-a-book`
- **THEN** 回落到索引第一本，页面正常渲染

#### Scenario: 数据请求失败
- **WHEN** 单本数据请求失败
- **THEN** 页面显示可重试的错误提示，导航与 tab 仍可用

### Requirement: 可寻址与反链

页面 MUST 接受 `?slug=` 预选书籍并把当前书同步回地址；书门面页 MUST 提供进入该书方法论图的入口。

#### Scenario: 直接寻址
- **WHEN** 访问 `/methodology/?slug=good-to-great`
- **THEN** 直接展示该书的方法论图，对应 tab 处于选中态

#### Scenario: 地址同步
- **WHEN** 在页面内切换书
- **THEN** 地址栏的 `slug` 同步更新，可复制分享

#### Scenario: 门面页入口
- **WHEN** 在 `/book/<slug>/` 页面
- **THEN** 存在一个「看这本书的方法论图 →」入口，点击进入该书对应的图

### Requirement: 响应式与导航溢出

页面 MUST 在 375 px 宽度下不产生整页横向滚动；顶部导航与书签 tab 的内容超出视口 MUST 在自身容器内横向滚动。

#### Scenario: 小屏无整页横滚
- **WHEN** 在 375 × 812 视口打开 `/methodology/`
- **THEN** 文档横向不溢出，缩放工具条与详情区仍可操作

#### Scenario: 导航内部滚动
- **WHEN** 视口窄到导航条目放不下
- **THEN** 导航条在自身范围内横向滚动，页面其余部分不跟着横移

#### Scenario: tab 内部滚动
- **WHEN** 9 个书签 tab 放不下一行
- **THEN** tab 条在自身范围内横向滚动，画布保持全宽
