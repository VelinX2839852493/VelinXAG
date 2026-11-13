# compaction

在 `agent/pre-step` 检查历史长度，超过现有阈值后调用模型总结旧消息，保留最近的消息，再同步持久化与内存会话。

`compactIfNeeded(agent)` 返回当前历史或压缩历史。没有超过阈值时直接返回历史副本；需要压缩时完成摘要、`overwrite` 和 `session.restore`，保证磁盘与内存历史一致。

外层收到取消时，会等待本次压缩完成后停止后续模型步骤。
