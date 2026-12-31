# 记忆召回的具体实现

[Agent 接入策略](README.md) · [记忆检索与排序](retrieval.md) · [横向对比](README.md#项目实现对照) · [社区评测](evaluation.md) · [全景图](../../README.md#agent-memory-技术路线全景图)

[OpenViking](#openviking) · [Mem0](#mem0) · [Hindsight](#hindsight) · [Cognee](#cognee) · [Letta](#letta) · [Claude Code](#claude-code) · [Deep Agents](#deep-agents) · [Google ADK](#google-adk) · [Zep](#zep)

各项工作按插件、接口和版本区分。资讯日期表示收录时间。源码和 PR 解释行为，效果仅引用有对应条件的公开实验。

## OpenViking

### 网关按新消息检索

**v0.5.0 · Gateway Beta**　客户端只需改变请求入口，网关夹在模型客户端和上游之间。会话开始时提供用户画像、记忆与技能目录。每当用户发来新消息，网关检索相关内容并追加到请求。

**为什么要保留旧内容？** 网关逐字节重用之前的注入内容，避免破坏上游提示缓存及 Claude 的签名。临近窗口上限时，由模型生成有界摘要替换较早的历史。开启 `show_recall` 可在回复开头观察本轮注入摘要，默认关闭，展示内容不会再交给模型。

这解释了网关为什么区分新消息和既有历史。[OpenClaw 插件](implementations.md#同一消息重试)在宿主内部另有实现，不能从网关行为推出插件的调用次数。

[设计与实现 #5625](https://github.com/volcengine/OpenViking/pull/5625) · [v0.5.0 发布说明](https://github.com/volcengine/OpenViking/releases/tag/v0.5.0) · [10 月 12 日资讯](../../reports/2026-10-12.md#1-openviking)

### 同一消息重试

**OpenClaw · 固定提交 1e2ce5d**　同一用户消息可能多次触发 `before_prompt_build`。如果只在检索结束后保存结果，并发重试仍会各自发起请求。插件把进行中的 Promise 也存入映射表。

1. **识别同一轮。** 优先取 `sessionId`，否则用 `sessionKey`。加上 `peer` 和 `currentUserMessageId` 构成键。缺少会话或消息 ID 就跳过这层缓存。
2. **共享执行。** 未命中时调用 `flow.run` 并立即缓存 Promise。命中时直接等待同一个 Promise。有上下文才用 `prependContext` 返回。
3. **控制失效。** 表超过 64 项时删除最早插入项。执行失败删除对应键，当次不注入，后续可以重新发起。

> **复用的单位是用户消息。** 工具输出不在键里。同轮出现新信息时，再次构建提示词可能仍拿到旧结果。要使用新证据，需要另有查询入口。

**证据边界**　Hook 的执行次数、共享流程次数、后端请求次数是三个计数。代码能解释前两者的关系，无法给出线上节省比例。ReFind 排除已读会话处理的是多轮搜索中的重复结果。

[源码 · 缓存与失败处理](https://github.com/volcengine/OpenViking/blob/1e2ce5d4a61745ae33d3aa025f2528ceace1378d/examples/openclaw-plugin/plugin/openviking-prompt-recall-hook.ts#L6-L38) · [插件配置](https://github.com/volcengine/OpenViking/blob/1e2ce5d4a61745ae33d3aa025f2528ceace1378d/examples/openclaw-plugin/docs/openviking-plugin-reference.md)

## Mem0

### 每轮自动注入

**Strands · mem0-strands v0.1.0**　`MemoryManager` 每轮调用 `Mem0MemoryStore.search()`，将相关记录前置到提示词。应用接入存储接口即可执行这条路径，模型无需先判断是否使用记忆工具。

自动触发解决的是“模型没想到要查”。每轮检索仍有开销，发布说明没有给出所有轮次中有多少真正受益。其他宿主可采用不同策略。

[Strands 发行说明](https://github.com/mem0ai/mem0/releases/tag/mem0-strands-v0.1.0) · [8 月 31 日资讯](../../reports/2026-08-31.md#6-mem0)

### 主动搜索提示

**9 月 28 日资讯 · 插件提示变化**　资讯记录 Pi、OpenCode、OpenClaw 和 DeepSeek 插件调整了搜索提示。遇到重复调查，或需要复用既有决定、修复、命令和结果时，再主动查历史。较早的提示更强调可能与历史相关的问题都要查，甚至并行搜索。

**它影响哪一步？** 提示影响模型是否调用工具，宿主自动搜索有自己的配置。仅凭提示变化无法判断每轮总请求下降多少。本项按当期资讯转述，未定位到当时每个插件的完整改动，不能当作所有版本的默认值。

[9 月 28 日资讯](../../reports/2026-09-28.md#6-mem0) · [对照 OpenClaw 自动路径](implementations.md#从候选到注入)

### 从候选到注入

**OpenClaw Skills · 固定提交 01e7109**　已启用 recall 时，`strategy` 先决定自动路径。下表统计一次有效 Hook 内尝试的查询，不包含模型主动调用工具的次数。

| 模式 | 用户长期记录 | 会话记录 | 自动查询 |
|---|---|---|---|
| smart（默认） | 查询 | 跳过 | 1 次 |
| always | 查询 | 有会话 ID 才查询 | 1 或 2 次 |
| manual | 跳过 | 跳过 | 0 次 |

**为什么排在前面的搜索结果还会消失？**

1. 清理发送者等前缀，按用户范围搜索。默认目标 15 条，长期候选上限取两倍，阈值 0.4。会话查询按 `run_id` 另取最多 5 条。
2. 去掉与长期结果 ID 重复的会话项。合并后先按类别，再按重要性，最后才比较搜索相关性。只看向量得分无法复原最终顺序。
3. 顺序选择至条数上限。普通记录放不进剩余预算就跳过，后面的短记录仍可入选。默认允许身份和配置绕过预算检查，但它们也累加已用量。选完再格式化。

> **1,500 token 是默认估算预算。** 条数上限、预算豁免和格式化都会影响最终长度。把这个数直接当作模型实际收到的 token 数会误判成本。

[自动分支](https://github.com/mem0ai/mem0/blob/01e71093f862b7a76d83384433f7be3a955da06e/integrations/openclaw/index.ts#L438-L486) · [排序与预算](https://github.com/mem0ai/mem0/blob/01e71093f862b7a76d83384433f7be3a955da06e/integrations/openclaw/recall.ts#L99-L157) · [查询与合并](https://github.com/mem0ai/mem0/blob/01e71093f862b7a76d83384433f7be3a955da06e/integrations/openclaw/recall.ts#L224-L289)

**相关证据**　[512 token 研究](evaluation.md#重排预算) 比较了其他重排算法。[DolphinBench](evaluation.md#任务执行) 测的是 Hermes 集成。两者均没有测这三个 OpenClaw 模式的优劣。

## Hindsight

### 按预算扩展段落

**Knowledge Banks · v1.2.2 · PR #6537**　固定条数无法保证返回文本的长度。这个文档检索接口移除了 `top_k` 和 `neighbors`，把“花多少工作找候选”和“交付多少内容”分开。该能力发布时受功能开关控制。

1. **候选规模。** `budget` 的 low、mid、high 分别对 50、200、500 个候选做排序。它控制参与排序的规模。
2. **交付规模。** `max_tokens` 默认 4096。还有预算时，从命中的文本段落向相邻段落扩展，将补全的窗口放进返回项的 `text`。
3. **重叠与媒体。** 两个窗口相遇时合并到排名更高的一项，避免重复交付。媒体命中按固定 64 token 加文本开销计算。

> **扩大候选池和增加返回预算解决不同问题。** 目标文档没有进入候选时，扩大上下文窗口帮不上忙。目标已经命中但缺少前后文时，扩展窗口才直接相关。

以上参数属于 Knowledge Banks 文档搜索。常规事实记忆的召回参数需单独核对。公开 PR 说明实现，未给出这次改动独立带来的任务成功率增益。

[实现与参数 #6537](https://github.com/hindsightai/hindsight/pull/6537) · [v1.2.2](https://github.com/hindsightai/hindsight/releases/tag/v1.2.2) · [11 月 23 日资讯](../../reports/2026-11-23.md#5-hindsight)

### 按用户消息间隔检索

**Coding Agents 0.9.0 · `autoInject: "recall"`**　每次用户提交消息，插件把会话计数加一。第一条消息先查一次。`autoInjectEveryTurns` 默认为 0，关闭周期性重查。设为正整数 N 后，插件从上次检索所在的用户轮次起，再过 N 轮重新检索。

**三条消息触发几次检索？** Hindsight 用模拟客户端记录 Claude Code 插件调用 `recallObservations` 的次数。

- **默认设置**　同一会话依次提交 `a`、`b`、`c`，只调用一次检索接口。
- **间隔设为 2**　依次提交 `first topic`、`second topic`、`third topic`，共调用两次。测试还核对了第二次查询的参数，内容只有 `third topic`。

这两项单元测试验证了触发次数和查询内容。要判断跳过中间一轮是否影响任务完成率，还需用相同任务比较两种设置。

**查询取自当次提交的用户文本。** 插件按长度预算截取过长的文本。一次提交之后，Agent 自己调用工具、读取结果和继续推理都不会增加用户轮次。这个间隔也适用于 `pages` 搜索，`reflect` 模式会忽略它。

[触发条件](https://github.com/hindsightai/hindsight/blob/e09735ad0d1a6aff59386169d662b0d3b70db95b/hindsight-integrations/coding-agents/src/core/hook.ts#L251-L276) · [查询构造](https://github.com/hindsightai/hindsight/blob/e09735ad0d1a6aff59386169d662b0d3b70db95b/hindsight-integrations/coding-agents/src/core/hook.ts#L132-L189) · [官方测试](https://github.com/hindsightai/hindsight/blob/e09735ad0d1a6aff59386169d662b0d3b70db95b/hindsight-integrations/coding-agents/src/core/hook.test.ts#L65-L102) · [对照其他触发方式](README.md#框架自动检索)

### 压缩后恢复

**Coding Agents 0.9.0**　项目方描述了一个具体失效过程。会话变长后宿主用摘要替换旧上下文，插件原先放入的记忆和页面列表也随之消失。后半段任务失去了一开始能看到的背景。

- 压缩被视作新的会话开始，下一条提示到达时再次提供记忆和页面。
- `sessionContext` 可固定放入指定页面或心智模型全文，避免稳定规则完全依赖当前问题的措辞。
- [按用户消息间隔检索](implementations.md#按用户消息间隔检索) 由用户提交消息的次数触发，查询使用当次用户输入。即使没有压缩也能触发。

官方说明确认恢复入口，未给出跨宿主统一的恢复命中率。相关系统级任务分数也不能单独归给这次修复。

[官方故障说明与配置](https://hindsight.ai/oss/blog/2026/11/30/coding-agents-090) · [相关系统评测](evaluation.md#任务执行)

### 仓库与分支过滤

**Coding Agents 0.9.0 · 共享库**　单仓库独立建库时，库本身就缩小了项目范围。多个仓库共享一个库后，只在写入时配置 `retainTags` 仍可能查到其他项目。`recallTags` 将自动召回和 reflect 限制在匹配的标签内。

官方配置同时对读写使用 `project:{gitProject}`。分支也会随记忆记录，可以用 `{branch}` 配置过滤。记录来源、按来源查询和授予访问权限是三件事。

[配置与原始示例](https://hindsight.ai/oss/blog/2026/11/30/coding-agents-090) · [12 月 7 日资讯](../../reports/2026-12-07.md#5-hindsight)

### 按会话动态选库

**Microsoft Agent Framework 0.2.0**　以前用静态 `bank_id` 配置 Provider。现在可以传入函数，根据 `session` 和 `state` 返回一个库 ID。同一个 Provider 因而可以按用户或会话分库。静态字符串配置依然有效。

这里由应用提供映射规则。它与 [Cognee 按查询选多个数据集](implementations.md#按问题选择数据集) 的区别在于使用什么信息做决定，以及是否允许一个请求命中多个库。

[实现 #7822](https://github.com/hindsightai/hindsight/pull/7822) · [集成发布](https://github.com/hindsightai/hindsight/releases/tag/integrations/agent-framework/v0.2.0) · [12 月 28 日资讯](../../reports/2026-12-28.md#5-hindsight)

### 子任务选择加入

**OpenClaw · v1.2.0**　此前定时任务、心跳和子 Agent 会话会在匹配会话规则前被跳过，既不读也不写。新开关 `skipOperationalSessions` 默认仍为 true。关闭后才会继续应用忽略和无状态规则。

PR 中的配置让定时任务读写，心跳和子任务只读。只配置会话匹配规则而保留前置跳过逻辑，无法达到相同效果。

[含配置的 PR #5963](https://github.com/hindsightai/hindsight/pull/5963) · [11 月 9 日资讯](../../reports/2026-11-09.md#5-hindsight)

### 关闭全文检索

**8 月 28 日 · 合并记录**　稠密向量检索与 BM25 原来共享一条联合查询。概念类问题即使不需要词面匹配，也会经过关键词分支。PR #3819 增加按库控制的 `enable_text_search`。

关闭后不再构造 BM25 查询分支，也跳过选词统计请求及对应参数。向量阈值和基于向量结果的图检索入口保持不变。代码路径减少了工作，实际延迟变化仍需实测。

[PR #3819](https://github.com/hindsightai/hindsight/pull/3819) · [8 月 28 日资讯](../../reports/2026-08-28.md#5-hindsight) · [进入发行版后的配置](implementations.md#纯向量配置)

### 纯向量配置

**9 月 21 日 · v0.10.0**　发行清单收录了 [此前合并的 #3819](implementations.md#关闭全文检索)。要观察纯向量召回，还须核对图和时间检索的开关，记录重排是否启用。单独关闭全文检索仍可能保留其他路径。

这两个日期分别记录合并和发行确认，属于同一项实现。发行说明没有证明纯向量在所有数据上更准确。

[v0.10.0 发布清单](https://github.com/hindsightai/hindsight/releases/tag/v0.10.0) · [9 月 21 日资讯](../../reports/2026-09-21.md#5-hindsight)

### 通过工具管理知识页

**Knowledge Base · MCP**　Agent 可以先浏览树或搜索，再读相关页。七个工具还支持建目录、创建、更新和删除。整库导出没有暴露为 MCP 工具，避免一次交付整个知识库。

官方在 8 月的文章中已经介绍该能力。全景图的 9 月 21 日是资讯收录时间。这里的知识页工具和 11 月发布的 Knowledge Banks 文档搜索是不同接口。

[官方工具清单](https://hindsight.ai/oss/blog/2026/08/26/knowledge-base-mcp-tools) · [9 月 21 日资讯](../../reports/2026-09-21.md#5-hindsight)

## Cognee

### 按问题选择数据集

**Search · v1.6.13**　路由阶段可以默认选择三个最匹配的数据集，调用者通过 `max_routed_datasets` 逐次指定范围。路由决定“去哪些库找”，结果 Top-K 决定“从找到的候选里交付多少”。

**如何判断证据丢在哪一步？** 先检查标注证据所在库是否入选，再检查库内召回与最终返回项。若第一步已漏选，增大文档返回数也无法补回。发行记录支持接口和默认值，未提供不同路由上限的命中率对照。

[v1.6.13](https://github.com/topoteretes/cognee/releases/tag/v1.6.13) · [12 月 16 日资讯](../../reports/2026-12-16.md#7-cognee) · [对比按会话选库](implementations.md#按会话动态选库)

### 按时间窗口重排

**Temporal Search · v1.6.3**　`since` 和 `until` 包含边界日期。时间锚点按与请求窗口的贴合程度重新排序。前者决定一条记录有没有资格进入结果，后者才影响它排在何处。

[ReFind 轨迹](README.md#refind-的两次检索) 同样展示了时间约束的作用，但用的是独立研究系统，不能用其成绩衡量 Cognee 的改动。

[v1.6.3](https://github.com/topoteretes/cognee/releases/tag/v1.6.3) · [10 月 12 日资讯](../../reports/2026-10-12.md#7-cognee)

## Letta

### 常驻块与归档

**8 月 28 日 · 项目基线**　Memory Blocks 保持在上下文中，可配置为只读。历史资料放入归档后，模型可以调用 `archival_memory_search` 做语义检索。常驻内容每轮占用空间，归档内容则依赖模型发现信息缺口并构造查询。

这里记录的是两种获取信息的方式。归档工具存在并不能说明在哪些问题上模型一定会主动使用它。要量化漏查，还需观察应当检索的任务和实际调用日志。

[上下文层次](https://docs.letta.com/v1-sdk/memory/context-hierarchy) · [归档工具](https://docs.letta.com/v1-sdk/memory/archival-memory) · [首期资讯](../../reports/2026-08-28.md#4-letta)

## Claude Code

### 索引与主题文件

**会话启动时**　启用自动记忆后，Claude Code 会读取记忆目录中的 `MEMORY.md`。启动时最多加载前 200 行或 25 KB，达到任一上限就停止。这个限制适用于索引，主题文件可以单独保存更详细的内容。

**任务进行中**　官方文档的目录示例里，`MEMORY.md` 与 `user_role.md`、`feedback_testing.md` 并列。启动时 Claude 能看到索引里的简述，需要核对细节时才用文件工具读取相应的主题文件。

[官方文档 · 自动记忆的加载方式](https://code.claude.com/docs/en/memory#how-it-works) · [对照 Letta 的记忆块](implementations.md#常驻块与归档) · [返回固定加载](README.md#固定加载)

## Deep Agents

### 启动文件与技能

**文件式上下文 · 补充对照**　`memory=` 指定启动时加载的记忆文件。`skills=` 提供流程性知识，先让模型看到技能描述，匹配任务后再读详细正文。后端负责文件存放与访问范围。

这里的选择发生在“是否打开完整文件”。描述缺乏可识别的任务信息时，模型可能根本不去读取。它与按向量相似度挑选历史对话、独立记忆模型决定何时提醒分别属于不同机制。

[官方记忆说明](https://docs.langchain.com/oss/python/deepagents/memory) · [技能发现与加载](https://docs.langchain.com/oss/python/deepagents/skills) · [对比 Letta](implementations.md#常驻块与归档)

## Google ADK

### 每次模型请求前搜索

**Python · `PreloadMemoryTool`**　启用这个工具后，每次 ADK 为该 Agent 组装新的模型请求，只要本轮用户消息中有文本，就调用一次 `search_memory`。计数单位是框架构建的请求，底层网络重试和记忆服务的缓存命中另计。

**用什么查？** ADK 从 `tool_context.user_content` 读取发起本轮对话的用户消息，把其中的文本片段用空格连起来。没有可用文本就跳过。调用工具后，框架为下一步推理重新组装请求，仍从同一条用户消息提取查询。工具输出可以进入模型上下文，但不会自动成为检索词。

**结果怎么用？** 工具把命中记录中的文本、作者和时间放在 `PAST_CONVERSATIONS` 标签内，作为临时用户消息插入本次模型请求。搜索失败、没有命中或提取不到正文时，原请求继续执行。

[逐步构建请求](https://github.com/google/adk-python/blob/d7a90997ee2da2535046957b03f07327eec98002/src/google/adk/flows/llm_flows/base_llm_flow.py#L288-L344) · [提取用户文本](https://github.com/google/adk-python/blob/d7a90997ee2da2535046957b03f07327eec98002/src/google/adk/utils/content_utils.py#L107-L126) · [预加载源码](https://github.com/google/adk-python/blob/d7a90997ee2da2535046957b03f07327eec98002/src/google/adk/tools/preload_memory_tool.py#L36-L97) · [对比按新消息触发](implementations.md#网关按新消息检索) · [何时需要再次检索](README.md#何时需要再次检索)

### 模型指定查询

**Python · `LoadMemoryTool`**　框架向模型提供一个带有必填参数 `query` 的工具。模型决定调用时写出查询，工具把它传给 `search_memory`，再把命中的记忆作为工具结果返回。

两种工具可以访问同一记忆服务。区别在于查询文本的来源。预加载沿用用户消息，模型调用工具时可以加入中途发现的人名、日期等条件。

[工具声明与执行](https://github.com/google/adk-python/blob/d7a90997ee2da2535046957b03f07327eec98002/src/google/adk/tools/load_memory_tool.py#L38-L104) · [对比预加载](implementations.md#每次模型请求前搜索) · [ReFind 如何补充日期条件](README.md#refind-的两次检索)

## Zep

### 最近四条消息与用户图谱

**v4 · Context Block**　应用调用 `thread.get_context()` 时提供当前会话的 ID。Zep 从会话找到所属用户，再用最近四条消息构造查询，结合语义、全文和图搜索，从该用户的图谱中组装一段上下文。

**四条消息限定了查询，历史记录仍可跨会话。** 命中的内容可以来自同一用户的其他会话，也可以来自已经写入图谱的业务数据。应用拿到组装好的文本后，再决定怎样放进模型请求。

若只需改变排版，可以用自定义模板，查询仍取最近四条消息。需要同时改变查询和输出格式时，应用可以自行搜索、组装上下文。

[Zep 检索文档](https://help.getzep.com/retrieving-context) · [对比当前用户消息](implementations.md#每次模型请求前搜索) · [返回方案全景](README.md#召回方案全景)
