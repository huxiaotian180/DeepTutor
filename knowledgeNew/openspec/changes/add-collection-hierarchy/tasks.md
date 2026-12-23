# 任务

## 1. 配置与构建

- [x] 1.1 新增 `portal/collections/leadership.json`，含 `id / order / title / eyebrow / subtitle / lede / thesis / tags / books`
- [x] 1.2 `build.mjs` 读取 `portal/collections/*.json`，校验 `id` 唯一、slug 存在、二级只能归属一个集合
- [x] 1.3 未归属的书归入 `ungrouped`；`books` 为空的集合跳过并输出摘要
- [x] 1.4 `manifest.json` 增加 `collections[]` 与 `books[].collectionId`，按 `order` 与 `id` 稳定排序
- [x] 1.5 生成一级封面 `assets/covers/collection-<id>.svg`，配置 `cover` 时优先使用
- [x] 1.6 生成 `dist/c/<id>/index.html` 壳页，注入 `window.COLLECTION_ID`
- [x] 1.7 构建摘要输出集合数、二级数、未分组数、被跳过的集合

## 2. 集合页与首页

- [x] 2.1 新增 `collection.html` / `collection.js` / `collection.css`
- [x] 2.2 集合页渲染封面、`eyebrow / title / subtitle / lede / thesis / tags` 与二级卡片（封面、标题、单元数、`lede`），缺字段隐藏
- [x] 2.3 首页书架改为集合卡片，保留分页、标签筛选与规模摘要
- [x] 2.4 首页卡片跳 `/c/:id/`；首页搜索保持全局，结果按一级分组
- [x] 2.5 只有一个一级时首页仍展示集合卡片并进入集合页

## 3. 层级导航

- [x] 3.1 二级门面页增加「首页 / 一级 / 二级」面包屑，返回链接改指集合页
- [x] 3.2 阅读页、系统总结页面包屑继承所属二级
- [x] 3.3 缺 `collectionId` 时面包屑省略一级，返回首页；未分组显示「未分组」

## 4. 一级作用域

- [x] 4.1 统一解析 `?c=`：缺失或非法回退第一个一级
- [x] 4.2 新增一级切换器，数量大于 1 时显示，切换写入 URL
- [x] 4.3 术语库、方法库、规则库、自检、图谱按当前一级过滤，计数同步
- [x] 4.4 门面页「跨书连接」与图谱只展示同一一级内的边
- [x] 4.5 发现层内部跳转（术语→方法、自检→阅读等）携带当前 `c`
- [x] 4.6 搜索页：从集合/二级进入时限定当前一级，结果可按一级定位

## 5. 验证

- [x] 5.1 构建失败用例：重复归属、缺失 slug、重复 id、坏 JSON
- [x] 5.2 兜底用例：未归属进「未分组」、空集合被跳过
- [x] 5.3 全链路：首页 → 集合页 → 二级 → 单元/系统总结，面包屑与返回正确
- [x] 5.4 临时第二个集合 + 一本书验证隔离与切换，验证后清理
- [x] 5.5 单集合、单二级时无空标签、空分组、无重复标题
- [x] 5.6 390 / 756 / 1440 三档无横向溢出，切换器键盘可操作
- [x] 5.7 `SOURCE_DATE_EPOCH` 固定时连续两次构建产物字节一致
