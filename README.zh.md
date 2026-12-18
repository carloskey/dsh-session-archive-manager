# 会话归档管理

[English](README.md) | 简体中文

[![DeepSeek Harness plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-35e0ff?style=flat-square)](https://github.com/carloskey/dsh-session-archive-manager)
[![GitHub release](https://img.shields.io/github/v/release/carloskey/dsh-session-archive-manager?style=flat-square)](https://github.com/carloskey/dsh-session-archive-manager/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-43f0a5?style=flat-square)](LICENSE)

为 DeepSeek Harness 增加一个 `archive_session` 工具和一个科幻仪表盘风格的「会话管理」页面。视觉语言沿用 [`dsh-automation-dashboard`](https://github.com/carloskey/dsh-automation-dashboard)：深蓝渐变背景、细网格、青色/琥珀/绿色语义色、等宽读数与发光面板。

自动化通过工具归档会话；页面支持按工作区筛选、单个或批量取消归档，以及对已归档会话的单个或批量永久删除。取消归档和删除都只存在于页面，不向模型提供对应工具。

## 功能

- **「会话管理」页面**：左侧栏全局入口，按 `全部 / 未归档 / 已归档` 查看会话，显示标题、所属工作区、最近更新和归档状态。
- **工作区筛选**：顶部「工作区」下拉框在全部列表页签和统计页签中生效；页签计数、列表、全选和批量操作都只作用于当前筛选出的工作区。未归入工作区的会话在存在时显示为单独选项。
- **取消归档**：已归档行提供单个「取消归档」；也可以勾选已归档会话后点击「取消归档所选」。未归档会话没有复选框，也不会被取消归档。
- **永久删除（不可恢复）**：已归档行提供单个「删除」；勾选后可以「删除所选」。删除前弹出确认框，列明目标并提示不可恢复。未归档会话不能删除。
- **「统计」页签**：只读统计，跟随当前工作区筛选，包含总览 KPI、工作区对比、会话类型、最近更新时间分布和行动提示。
- **`archive_session` 工具**：自动化任务用它归档当前工作区内明确指定的会话，典型用法是归档自己派生出的子任务会话；调用方本身不必是目标。归档状态与原生归档共用同一份数据。

## 工具语义

`archive_session({ session_ids: string[] })`

- `session_ids` 为明确指定的会话 ID，一次 1–20 个，重复项忽略；不支持按标题匹配或“归档全部”。
- 目标必须满足其一：
  - 属于调用方所在的工作区；或
  - 是调用方的派生会话（沿会话的 `parentSession` 会话链回溯到调用方，例如子智能体会话）。
- 运行中的目标不会被强制停止：目标仍活动时返回 `active`，不归档；其它目标的结果不受影响。
- 已在归档集合中的目标返回 `already_archived`；不存在返回 `not_found`；不在作用域内返回 `outside_workspace`。
- 调用方可以把自己放进目标列表：它会被放到最后处理，并使用宿主原生的 `stopActivity` 归档，因此会停止本次自动化运行；排在它前面的目标已经处理完。
- 工具只归档，不提供取消归档或删除能力。

返回值为每个目标的逐项结果和汇总计数：

```json
{
  "caller_session_id": "…",
  "results": [
    { "session_id": "…", "status": "archived" },
    { "session_id": "…", "status": "active", "message": "…" }
  ],
  "summary": { "archived": 1, "already_archived": 0, "failed": 1 }
}
```

## 页面说明

- 取消归档调用宿主原生的 `workspaces.unarchiveSession`；会话回到未归档列表，并恢复原先在工作区中的位置（宿主原生行为）。
- 批量取消归档逐项执行；部分失败时保留失败项并显示原因，成功的项从选中集合移除。
- 归档集合、工作区、会话新增或改名由宿主事件自动更新页面；删除后会刷新客户端的会话列表。页头显示更新时间，并提供「刷新」按钮。
- 极少数情况下，归档集合里的 ID 已无法在会话列表中找到，页面仍会显示一条「会话记录不可用」的行，以便取消归档或清理。

### 永久删除的具体行为

删除操作通过同源接口 `POST /api/session-archive-manager/sessions/delete` 完成。Host 端使用 `ctx.connection.requestRejection()` 做 Host/Origin 与登录 Peer 校验，并检查请求方法、`Content-Type`、请求体大小（256 KiB）、JSON 结构和目标数量（1–500）；模型工具无法调用该接口。

每个目标在删除前都会重新校验：

- 仍处于归档状态；未归档返回 `not_archived`。
- 没有运行中的工作（`workspace/session-activity` 为空）；否则返回 `active`。
- 在当前 Host 中没有加载中的 Agent 或 Session；否则返回 `in_use`，稍后重试即可。
- 如果存在持久化记录，必须是本地 JSONL 存储，且会话日志位于持久化根目录下两级（`<root>/<project>/<session>/`）的会话自有目录内；否则返回 `unsupported`。校验失败不会删除任何文件。删除文件前会再次同步检查归档与加载状态。

删除成功后依次清理：

1. 删除整个会话自有目录（日志、历史格式、锁文件等）。
2. 删除投影缓存域 `session_projcache` 中该会话的记录。
3. 从所属工作区移除该会话，并移除置顶记录。
4. 通过 `ctx.sessionQuery.searchSessions()` 触发宿主对全文搜索 SQLite 索引的对账，使已删除会话的索引行在同一次删除中清理；未挂载搜索或搜索被禁用时跳过。
5. 最后移除归档记录并返回逐项结果；批量删除逐项执行，部分失败会显示失败原因，成功项保留删除结果。

补充说明：

- 删除不会级联删除其它会话（包括派生的子会话），也不会删除工作区文件；被派生会话引用的共享附件不会被清理。
- 如果文件已删但后续元数据清理失败，会话会保留在归档集合中并返回 `error`；此时页面显示为不可用的归档行，可以再次执行删除以完成元数据清理。搜索索引对账失败也会按此处理，避免在索引可能仍有残留时报告成功。
- 删除只支持当前本机默认的 JSONL 会话持久化布局；遇到无法识别的布局会拒绝删除，不做猜测式清理。
- 只检查当前 Host 进程内的运行/加载状态；不要在另一个 DSH 进程仍使用同一持久化根目录并打开该会话时执行删除。

## 统计口径

「统计」页签只读，跟随顶部工作区筛选：

- **总览 KPI**：总会话、未归档、已归档、归档率（已归档 / 总会话，四舍五入到整数百分比）、运行中数量。
- **工作区对比**：按当前筛选范围内的会话数降序，列出每个工作区的总数、未归档、已归档和归档率；未归入工作区的会话归入「未归入工作区」。
- **会话类型**：主会话、派生子会话（`origin=subagent` 或存在 `parentId`）以及元数据不可用的归档条目。
- **最近更新时间分布**：`7 天内 / 8–30 天 / 31–90 天 / 90 天以上`，存在更新时间未知的条目时额外显示一档；使用会话 `updatedAt`，不是创建时间。
- **行动提示**：已归档可清理数量；超过 30 天未更新且当前未运行的未归档候选数量；在归档集合中但找不到会话记录的异常条目数量。统计只展示数字，不会自动执行操作。

## 安装

1. 在 DSH 的 **Plugins** 页面选择 **Add plugin**，填入本仓库地址或本地插件目录。
2. 启用后刷新页面，左侧栏会出现「会话管理」入口。
3. 也可以把本仓库固定到某个 release 标签后通过本地目录安装。

## 使用

1. 在自动化任务中调用 `archive_session` 并传入目标会话 ID。
2. 打开「会话管理」：
   - 在「全部」或「已归档」页签中勾选已归档会话，批量取消归档或删除；
   - 用顶部「工作区」筛选某个区域；
   - 在「统计」页签查看当前筛选范围内的只读分析。

## 开发与测试

仓库不依赖构建步骤，Host 与浏览器端都是直接可加载的 ES 模块。需要 Node.js 22+。

```sh
npm test          # Host、删除、Client 注册测试
npm run check     # 语法检查 + 全部测试
```

测试仅依赖 Node 内置模块，不需要安装依赖。

## 已知限制

- 取消归档依赖宿主的 `workspaces.unarchiveSession`；删除依赖本机 `dsh-session-persistence-jsonl` 的目录布局和投影缓存域 `session_projcache`，若未来 DSH 变更这些内部布局，插件会拒绝无法识别的删除，而不会冒险删除。
- 只检查当前 Host 进程内的状态；不要在另一个 DSH 进程仍使用同一持久化根目录并打开该会话时执行删除。
- 不统计创建时间/归档时间趋势、消息数或 Token 数；这些需要额外的 Host 聚合。
- 科幻视觉沿用 `dsh-automation-dashboard` 的固定配色方案，同时提供明暗两套变量；在宿主暗色主题下显示为参考设计中的深蓝荧光风格。

## 许可

[MIT](LICENSE) © carloskey
