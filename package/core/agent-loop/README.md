# agent-loop

单次对话编排服务，负责组合系统提示与用户输入，调用模型并返回回复文字。

## 接口与实现

- `src/type.ts` 定义 `AgentLoopService`，供包内实现和上下文类型声明使用。
- 默认导出的 `AgentLoopServiceImpl` 继承 Cordis `Service` 并实现该接口。
- 注册插件后通过 `ctx.agentLoop: AgentLoopService` 调用，调用方不依赖实现类。
- `chat(prompt: string): Promise<string>` 接收用户文本，返回第一条助手回复的内容。

服务依赖 `ctx.llm: LlmService`，需在调用 `chat()` 前注册 LLM 插件。当前系统提示为“你是大鲸鱼”。

当前未实现多轮历史和工具调用循环。调用链假定模型返回有效的 Chat Completions JSON；HTTP 错误及响应结构校验尚未封装。
