# SDD Workflow

## 1. Purpose

本文件定义本项目后续默认开发方式：`Spec-Driven Development`。

目标是避免以下问题：

- 直接编码，未先确认任务边界
- 同时推进多个不连贯方向
- 改动完成后没有回写任务状态
- `CHANGELOG` 与真实实现脱节

## 2. Source Priority

开发时文档优先级固定如下：

1. [spec.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/spec.md)
2. [architecture.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/architecture.md)
3. [design.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/design.md)
4. [db-schema.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/db-schema.md)
5. [tasks.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/tasks.md)

如果实现与文档冲突，先更新文档，再做大改。

## 3. Standard Flow

每次开发严格按以下顺序进行。

### Step 1: 选 Task

- 打开 [tasks.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/tasks.md)
- 只选择一个主任务作为当前任务
- 将其状态更新为 `in_progress`

### Step 2: 对齐文档

- 读取该 task 对应的 source docs
- 提炼目标、边界、依赖、验收标准
- 如果文档不够明确，先补文档，不直接猜实现

### Step 3: 设计变更

- 明确会改哪些模块
- 明确需要新增哪些接口、数据结构、表
- 尽量先做最小闭环

### Step 4: 实现

- 只围绕当前 task 实现
- 避免顺手扩散到不相干模块
- 如果发现依赖缺失，新增子任务，不直接越界扩展

### Step 5: 验证

- 至少做一项验证：
  - 自动化测试
  - 编译检查
  - 手工接口验证
  - UI 页面验证

### Step 6: 回写记录

- 更新 [tasks.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/tasks.md)
  - 把 task 改成 `done` 或保留 `in_progress`
  - 补完成记录
- 更新 [CHANGELOG.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/CHANGELOG.md)

## 4. What Must Exist Before Coding

编码前至少要明确以下四项：

- Why:
  - 这个任务解决什么产品问题
- What:
  - 这次只做哪些范围
- Where:
  - 会改哪些文件和层次
- Done:
  - 什么条件下算完成

## 5. What Must Be Avoided

- 不先选 task 就开始写代码
- 在一个回合里同时推进多个主方向
- 没有验证就宣称完成
- 改了行为但不更新 `tasks.md`
- 改了功能但不更新 `CHANGELOG.md`

## 6. Task Granularity Rule

任务粒度建议满足：

- 一次任务能在 1 到 3 个连续开发回合内完成
- 一个任务只服务一个清晰目标
- 如果改动跨越多个子域，应拆成多个 task

不合适的任务：

- “把整个平台做完”
- “顺手把监控、交易、回测都一起补了”

合适的任务：

- “让 `/api/stocks/{symbol}/sync` 进入 job run 链路”
- “让监控页接入真实 `/api/monitor/*` 接口”
- “把回测结果持久化到 `backtest_runs` 与 `backtest_trades`”

## 7. Completion Discipline

完成一个 task 后必须记录：

- 做了什么
- 改了哪些文件
- 怎么验证的
- 还有什么遗留风险

如果任务未完成，也要记录：

- 卡在哪里
- 缺什么依赖
- 下一步是什么
