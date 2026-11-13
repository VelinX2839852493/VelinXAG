# agent

提供 Agent、流式消息增量和生命周期事件类型。

`agent/request-error` 携带 `agent`、原始 `error` 和从 1 开始的 `retry` 序号。
监听器返回 `{ kind: 'retry' }` 时，循环重新请求本步模型；没有决定时继续抛出原始错误。

`Agent.cancel(cause?, options?)` 请求停止当前轮，默认原因为 `{ kind: 'user' }`，并清空待处理输入。
应用退出时使用 `{ kind: 'disposed' }`；`{ keepInbox: true }` 保留队列，等待新输入唤醒。
取消本身立即返回，由 `preStep()` 检查取消状态；`whenIdle()` 等待实际空闲。
取消状态保存在 Agent 实例内，普通执行异常仍会使等待失败。

`src/approval.ts` 声明 `sandbox/approval` 事件及 `SandboxApprovalRequest`。
只有终端工具申请更宽权限时才触发；监听器通过修改 `allowed` 和 `reason` 返回决定。
申请的初始 `allowed` 为 `false`，包含具体命令、工作目录、目标权限和所属 Agent，授权不跨工具调用保存。

独立审批包使用 `ctx.on('sandbox/approval', async (payload) => { ... })` 注册监听器。
