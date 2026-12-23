# 任务

## 1. 策略数据

- [x] 1.1 新增 `portal/wizard-strategy.json`：4 个角色、5 个问题域、`defaults`
- [x] 1.2 用当前两本书填满题目：10 道题覆盖 5 个问题域，每题 `books[]` 指向真实单元
- [x] 1.3 题目 `conflict` / `action` 只使用两本书的现有观点，不写库外书名

## 2. 构建生成

- [x] 2.1 `buildPaths()` 读取策略，校验 `domain` / `roles` / `questions` 结构
- [x] 2.2 按 `books[]` 顺序展开步骤，`why` 复用 `unitWhy()` 从 `takeaways[0]` 派生
- [x] 2.3 剔除失效 slug / unit，写入 `missing[]`，按 `minBooks` / `minCoreSteps` 判定发布或下线
- [x] 2.4 `paths.json` 同 id 人工路线优先，策略跳过并告警（实测输出「moat: 已跳过策略生成」）
- [x] 2.5 `autoPathForBook()` 改为累加式选取：首讲 → 框架最密中段 → 收尾讲 → 其余单元，核心 ≤16 分钟、≥2 步，未选中的收尾讲降为 optional
- [x] 2.6 未被覆盖的书补 `origin: auto` 主线，角色取 `defaults.fallbackRole`
- [x] 2.7 产物补 `roles[]`、`role`、`origin`、`degraded`、`missing[]`，`paths.json` 顶层写 `roles` / `domains`

## 3. 构建闸门

- [x] 3.1 未定义的角色 / 域、结构缺字段 → 构建失败（实测 `roles:["ghost"]` 报「含未声明角色 ghost」）
- [x] 3.2 策略正文出现库外《书名》或下架书目 → 构建失败
- [x] 3.3 两次生成结果不一致 → 构建失败
- [x] 3.4 发布路线数为 0 → 构建失败
- [x] 3.5 删书导致的降级 / 下线只告警，不中断构建

## 4. 前端

- [x] 4.1 `wizard.js` 删除 `ROLES` / `DOMAIN_HINTS` 常量，改读 `data.roles` / `data.domains`
- [x] 4.2 角色过滤改为 `(r.roles || [r.role]).includes(role)`，`readState()` 同步
- [x] 4.3 结果页在 `degraded` 时显示「证据已按现有书目调整」

## 5. 验证

- [x] 5.1 清空 `dist/` 后 `node portal/build.mjs` 通过，生成 10 条策略路线、25 个步骤；`/wizard/` 第一步出现 4 个角色（5 / 5 / 4 / 4 条路线）
- [x] 5.2 三步走通到结果页：一号位 → 战略与取舍 → 增长该踩油门还是收拳头，结果页展示两本书的步骤、分钟数与控制台零报错
- [x] 5.3 《好战略，坏战略》由策略路线进入向导；另把该书移出书库验证兜底主线：生成 `auto-he-ai-business-10-lectures`（3 步、核心 14 分钟）
- [x] 5.4 移出一本书后 `paths.json` 仍生成兜底主线，向导不空；整体构建会被既有的主题 scope 闸门拦截（该约束早于本变更，不属于向导生成逻辑）
- [x] 5.5 连续两次构建 `paths.json` 字节一致（`diff` 无差异），确定性通过
- [x] 5.6 把某题 `roles` 改成未定义值，构建返回非零并指出题目 id
- [x] 5.7 临时把某题的可选单元改成 `u99`：该题 `degraded=true`，`missing` 记录原因，仍正常发布
