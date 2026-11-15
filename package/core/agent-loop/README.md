# agent-loop

工具执行上下文现在携带 `id`、`agent` 和 `callId`，供终端工具按需发起权限升级申请。
循环本身不审批每一次工具调用；普通命令仍直接交给工具按默认沙箱策略执行。

对话编排服务，负责组合系统提示与会话历史，调用模型并循环执行工具，返回最终回复。

## 接口与实现

- `src/type.ts` 定义 `AgentLoopService`，供包内实现和上下文类型声明使用。
- 默认导出的 `AgentLoopServiceImpl` 继承 Cordis `Service` 并实现该接口。
- 注册插件后通过 `ctx.agentLoop: AgentLoopService` 调用，调用方不依赖实现类。
- `create(session, sessionId, agentOptions): Agent` 创建绑定会话的 `ReactLoopAgent`；`agentOptions.think` 指定模型思考强度。
- `ReactLoopAgent` 实现 `Agent` 接口，维护消息队列、运行状态与模型和工具的循环。

服务依赖 `ctx.llm`、`ctx.settings`、`ctx.systemPrompt` 和 `ctx.agentTools`，需在使用 Agent 前注册对应插件。
每次尝试模型请求前，从 `settings.getSelectedOption('llm')` 读取当前值，经 `parseLlmConnection` 校验后，作为第四个参数传给 `llm.chatStream()`。
配置来源在循环外层处理，LLM 服务只接收连接对象，不直接依赖 settings。

## 执行顺序

1. 调用 `followup(message)` 提交下一轮输入，或调用 `steer(message)` 提交当前轮的补充输入。方法入队后立即返回；Agent 空闲时会启动驱动器。
2. `wakeDriver()` 保证同一实例只运行一个驱动器；`kick()` 仅顺序调用 `turn()`，不领取消息。
3. `turn()` 的首步调用 `preStep('next-turn', agent)`，由它领取全部补充消息和一条普通消息；后续步骤使用 `next-step`，只领取补充消息。`preStep()` 统一预处理和保存输入、刷新请求数据，并触发 `agent/pre-step`；返回 `reject` 时结束本轮。
4. `step(prepared)` 解析当前连接配置并发送模型请求，保存完整助手消息，并顺序执行和保存本次工具结果，然后把助手消息返回给 `turn()`。后续每一步都会先领取新到的补充消息。
5. 若回复不含工具调用但还有补充消息，则继续本轮；否则触发 `agent/turn-end` 并返回最后的回复正文。驱动器继续领取下一轮输入，最终恢复 `idle`。

`whenIdle(): Promise<void>` 等待当前驱动器完成，等待期间若驱动器更换则继续等待；它不返回某条消息的回复。模型、工具或插件异常会向外传递，驱动器仍会恢复 `idle`，不会自动重试失败轮次。

## 运行时取消

```ts
agent.cancel()
await agent.whenIdle()
```

取消状态保存在 Agent 实例的 `AbortController` 中；`turn()` 无参数，取消检查集中在 `preStep()`，`step()` 保持原有模型和工具执行流程。
`cancel()` 默认清空 `nextTurn` 和 `nextStep`，只标记取消；`preStep()` 发现取消时抛出原因，由 `kick()` 收尾并恢复 `idle`，正常取消不会使 `whenIdle()` 失败。
`cancel({ kind: 'user' }, { keepInbox: true })` 保留输入但不自动继续，下一次 `followup()` 或 `steer()` 会唤醒驱动器。
取消期间收到的新消息只入队，不自动重启；空闲后提交新输入再唤醒驱动器。

取消在下一次 `preStep()` 检查时生效，预处理完成后也会检查一次，避免继续进入模型步骤。
模型、工具、压缩和审批内部不添加取消处理，工具循环也不逐项判断或补造结果。当前步骤若自然结束本轮，则保留原有结束流程；若还要继续下一步，会在 `preStep()` 停住。

升级审批由终端工具内的权限申请分支触发，独立 `approval` 包监听处理；循环不永久改变沙箱模式。

## 模型请求重试

`step()` 只围绕 `llm.chatStream()` 尝试请求，失败时触发 `agent/request-error`，由独立 `llm-retry` 插件判断是否重试以及等待多久。
重试使用同一份消息和工具定义，不重新进入 `preStep()`；每次尝试前重新解析当前连接，保持配置切换从下一次请求生效。请求成功后才保存助手消息、顺序执行工具，工具异常不会触发模型重试。
配置缺失或字段无效会产生 `LLM_CONFIG_ERROR`，现有重试策略不会重试这种错误。
默认策略仅重试网络失败和 HTTP 429、502、503、504，最多两次，分别等待 1 秒和 2 秒。流式读取中途失败保持报错。
取消仍然只在 `preStep()` 检查，重试循环不新增取消检查。

## 验证

在仓库根目录运行 `node --import=tsx --test package/core/agent-loop/test/step.test.ts`，验证普通回复、工具顺序、补充输入、下一轮排队及异常后的状态恢复；测试使用本地模型桩，不请求外部服务。
