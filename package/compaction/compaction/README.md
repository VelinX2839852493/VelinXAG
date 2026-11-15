# compaction

在 `agent/pre-step` 检查历史长度，超过现有阈值后调用模型总结旧消息，保留最近的消息，再同步持久化与内存会话。

依赖 `tokenMeter`、`llm`、`settings` 和 `sessionPersistence` 服务。系统提示与历史由 `ctx.tokenMeter.measure(messages)` 统一计量；压缩阈值、最近消息保留和摘要逻辑仍在本包内维护。
需要生成摘要时，本包从 `settings.getSelectedOption('llm')` 读取当前连接，经 `parseLlmConnection` 校验后，作为第四个参数传入 `llm.chat()`。LLM 只使用传入的 URL、模型名和 Key，不读取 settings。

`compactIfNeeded(agent)` 返回当前历史或压缩历史。没有超过阈值时直接返回历史副本；需要压缩时完成摘要、`overwrite` 和 `session.restore`，保证磁盘与内存历史一致。

外层收到取消时，会等待本次压缩完成后停止后续模型步骤。
