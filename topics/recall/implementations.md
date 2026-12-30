# 六种项目实现

[专题首页](README.md) · [社区评测](evaluation.md) · [技术全景图](../../README.md#agent-memory-技术路线全景图)

**先选一个决策点。** 同轮重试看 [OpenViking](#openviking)，搜索范围和预算看 [Mem0](#mem0)，跨会话恢复看 [Hindsight](#hindsight)，多库路由看 [Cognee](#cognee)，常驻与按需加载看 [Letta](#letta) 和 [Deep Agents](#deep-agents)。

截至 2026-12-30。下文按插件、SDK 或发行版分别说明。周报记录当时的发布状态，源码链接用于解释机制。周报导出案例用于解释机制。各节末尾的社区实验按问题关联，具体受测系统与版本见实验条件。

## OpenViking

**同一条消息重试时，怎样避免重复检索？**

10 月的 Gateway Beta 在模型请求经过网关时检索并注入记忆。这里进一步看 OpenClaw 插件的实现，复用逻辑发生在宿主构建提示词的阶段。两条接入路径有各自的生命周期。[10 月 12 日周报](../../reports/2026-10-12.md#1-openviking)

1. 宿主允许访问会话及修改提示词后，插件注册 `before_prompt_build`。共享流程先准备输入，标记跳过时直接返回。
2. 插件以会话标识、peer 和当前用户消息 ID 拼接键。第一次调用先缓存正在执行的 Promise，并发重试可以等待同一结果。缺少会话或消息 ID 时不会建立这个键。
3. 成功后通过 `prependContext` 返回文本。缓存超过 64 项会淘汰最早插入的键。失败时删除该键，本次不注入，后续可重试。默认 sender 模式的自动召回范围包括共享用户记忆和当前发送者记忆。

**落到案例。** 同轮重建提示词时可复用 M1。工具输出变化不在上述键中，不能指望仅靠重复执行该 Hook 找到 M2。补查需要显式的新查询入口。检查并发重试时应分别记录 Hook 次数、共享流程执行次数和后端搜索次数。

[固定提交的 Hook](https://github.com/volcengine/OpenViking/blob/1e2ce5d4a61745ae33d3aa025f2528ceace1378d/examples/openclaw-plugin/plugin/openviking-prompt-recall-hook.ts#L6-L38) · [身份与 Profile 规则](https://github.com/volcengine/OpenViking/blob/1e2ce5d4a61745ae33d3aa025f2528ceace1378d/examples/openclaw-plugin/docs/openviking-plugin-reference.md) · [相关实验 · 补查与会话去重](evaluation.md#主动补查)

## Mem0

**自动检索会查几次，候选多了怎么取舍？**

8 月的 Strands MemoryStore 支持自动注入，9 月部分插件收紧了对主动搜索的提示。以下查看 OpenClaw 的 Skills 模式。显式工具使用和自动 Hook 可以同时存在。[8 月 31 日周报](../../reports/2026-08-31.md#6-mem0) · [9 月 28 日周报](../../reports/2026-09-28.md#6-mem0)

| 策略 | 每次有效 Hook 的请求 | 适用的验证问题 |
|---|---|---|
| `smart`（此路径默认） | 查用户长期记忆 | 仅靠长期记录能找到 M1 吗？ |
| `always` | 在取得会话标识时追加一次会话查询 | 会话结果能否带来新证据？ |
| `manual` | 跳过这条自动查询路径 | 模型是否主动查找 M2？ |

清洗提示词中的发送者元数据后，长期查询携带用户范围和得分阈值，候选上限为目标条数的两倍。会话结果按 ID 与长期结果去重。候选先按类别，再按重要性和检索分数排序，最后分配预算。这意味着检索分最高的条目也可能被排除。

**落到案例。** 记录修复经验在原始候选和最终注入中的位置。该提交的模块默认目标为 15 条、阈值 0.4、估算预算 1,500 tokens。身份和配置类可优先保留，预算允许例外。中文场景应使用实际模型的 tokenizer 复核。

[策略分支](https://github.com/mem0ai/mem0/blob/01e71093f862b7a76d83384433f7be3a955da06e/integrations/openclaw/index.ts#L438-L541) · [排序与预算](https://github.com/mem0ai/mem0/blob/01e71093f862b7a76d83384433f7be3a955da06e/integrations/openclaw/recall.ts#L108-L167) · [查询和去重](https://github.com/mem0ai/mem0/blob/01e71093f862b7a76d83384433f7be3a955da06e/integrations/openclaw/recall.ts#L240-L311) · [相关实验 · 固定预算重排](evaluation.md#重排预算) · [Mem0 在 DolphinBench 上的表现](evaluation.md#任务执行)

## Hindsight

**一次任务很长，压缩上下文后如何恢复？**

Coding Agents 0.9.0 的 `sessionContext` 可以固定加载知识页或 mental model。压缩后下一次提示会重新执行会话开始时的加载。长会话可配置 `autoInjectEveryTurns`，每隔 N 轮用最新提示检索。共享 bank 可用 `recallTags` 缩小到当前仓库。写入时带分支标签与查询时按分支过滤是两个配置动作。[官方集成说明](https://hindsight.ai/oss/blog/2026/11/30/coding-agents-090) · [12 月 7 日周报](../../reports/2026-12-07.md#5-hindsight)

**不同集成有不同触发点。** oh-my-pi 的示例在首轮拼接最近几条用户输入并限制字符数，执行中允许模型调用 `recall`。OpenClaw 还允许单独决定子任务是否使用记忆。Microsoft Agent Framework 0.2.0 集成可以根据运行时状态选择 bank。[oh-my-pi 实现解析](https://hindsight.ai/oss/blog/2026/06/08/oh-my-pi-hindsight-memory) · [11 月 9 日](../../reports/2026-11-09.md#5-hindsight) · [12 月 28 日](../../reports/2026-12-28.md#5-hindsight)

**落到案例。** 把长期固定的版式约定放入启动页，F07 交给定向查询。人为在初稿之后触发压缩，检查 M1 能否恢复。再给另一个仓库加入冲突模板，检查召回范围。

**检索后端也在演进。** 8 月按库关闭全文检索的能力已合并，9 月进入 v0.10.0，同期知识页可通过 MCP 管理。11 月 v1.2.2 为 Knowledge Banks 增加带 token 预算的检索，使用时需确认开关。[8 月 28 日](../../reports/2026-08-28.md#5-hindsight) · [9 月 21 日](../../reports/2026-09-21.md#5-hindsight) · [11 月 23 日](../../reports/2026-11-23.md#5-hindsight) · [相关实验 · Hindsight 在 DolphinBench 上的表现](evaluation.md#任务执行)

## Cognee

**多个数据集里都有“周报”，从哪里找？**

v1.6.3 的时间搜索包含起止边界日期，并按时间窗口贴合程度重排。v1.6.13 进一步支持每次请求设置 `max_routed_datasets`，默认路由到三个数据集。路由预算限制搜索涉及的库，文档结果的 Top-K 限制最终候选数。扩大后者无法找回在路由阶段被排除的数据集。

**落到案例。** 如果模板库、排障库和归档库按用途拆开，第一步记录模板库是否入选，F07 出现后重新检查排障库。先限定授权范围，再在其中路由。对照固定库、自动路由、全部已授权库三种配置，比较目标库命中、证据命中及开销。

[时间检索周报](../../reports/2026-10-12.md#7-cognee) · [数据集路由周报](../../reports/2026-12-16.md#7-cognee) · [v1.6.13 发布说明](https://github.com/topoteretes/cognee/releases/tag/v1.6.13) · [相关实验 · 证据覆盖与答案质量](evaluation.md#证据检索)

## Letta

**哪些内容值得一直占用上下文？**

Letta 的 Memory Blocks 持续出现在上下文中，可配置只读。较大的历史资料可以留在归档记忆里，模型通过 `archival_memory_search` 输入查询。前者持续付出上下文成本，后者依赖模型意识到自己缺少信息。

**落到案例。** 适用于所有周报的双栏规则可放进 block。一次性的 F07 修复记录适合归档。给同一 Agent 一条与周报无关的请求，测常驻内容额外占用多少 token。再用报错任务检查它是否发起查询。全景图 8 月节点标记的是当时的项目基线。

[上下文层次](https://docs.letta.com/v1-sdk/memory/context-hierarchy) · [归档查询](https://docs.letta.com/v1-sdk/memory/archival-memory) · [首期记录](../../reports/2026-08-28.md#4-letta) · [相关实验 · 主动补查](evaluation.md#主动补查)

## Deep Agents

**操作手册很长，什么时候加载全文？**

用 `memory=` 指定启动时需要的记忆文件。对于可复用流程，`skills=` 让 Agent 先看到技能描述，任务匹配后才读取完整文件。后端决定数据存放位置，部署方还需配置用户和共享范围。

**落到案例。** 把短版式约定放进项目记忆，将“PDF 导出时出现字体缺失或 F07”写入技能描述，详细修复步骤留在正文。检查三件事：描述是否可见、报错后有没有读取技能、实际是否按步骤验证成品。只注入目录可节约上下文，但描述漏掉典型症状会降低可发现性。

[Deep Agents 记忆文档](https://docs.langchain.com/oss/python/deepagents/memory) · [相关实验 · 提醒时机](evaluation.md#注入时机)

[回到专题](README.md) · [查看全部社区评测](evaluation.md)
