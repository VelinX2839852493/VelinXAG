# token-meter

独立的文本 token 计量模块，通过 Cordis 注册 `ctx.tokenMeter`。接口位于 `src/type.ts`，由 `src/index.ts` 的 `TokenMeterServiceImpl` 实现。

`measure(messages)` 接收包含系统提示和历史的消息数组，统计正文、文本内容块、`reasoning_content` 和序列化后的工具调用。沿用现有公式：`ceil(总字符数 / 4) + 消息条数 × 4`，不修改输入。

本次仅拆分职责，估算仍不包含图片和独立工具定义，也不使用真实 API usage 校准。计量模块不监听 Agent 事件、不判断压缩阈值，也不调用模型；这些行为仍由 `compaction` 负责。

在 bundle 中先加载 `token-meter`，再加载依赖它的 `compaction`。
