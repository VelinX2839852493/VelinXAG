# agent-loop

工具执行上下文现在携带 `id`、`agent` 和 `callId`，供终端工具按需发起权限升级申请。
循环本身不审批每一次工具调用；普通命令仍直接交给工具按默认沙箱策略执行。

对话编排服务，负责组合系统提示与会话历史，调用模型并循环执行工具，返回最终回复。

## 接口与实现

- `src/type.ts` 定义 `AgentLoopService`，供包内实现和上下文类型声明使用。
- 默认导出的 `AgentLoopServiceImpl` 继承 Cordis `Service` 并实现该接口。
- 注册插件后通过 `ctx.agentLoop: AgentLoopService` 调用，调用方不依赖实现类。
- `chat(agent: Agent, prompt: Message['content']): Promise<string>` 接收 Agent 和用户输入，返回不再调用工具的助手回复。

服务依赖 `ctx.llm`、`ctx.systemPrompt` 和 `ctx.agentTools`，需在调用 `chat()` 前注册对应插件。

升级审批由终端工具内的权限申请分支触发，独立 `approval` 包监听处理；循环不永久改变沙箱模式。
