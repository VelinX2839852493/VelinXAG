# agent

提供 Agent、流式消息增量和生命周期事件类型。

`src/approval.ts` 声明 `sandbox/approval` 事件及 `SandboxApprovalRequest`。
只有终端工具申请更宽权限时才触发；监听器通过修改 `allowed` 和 `reason` 返回决定。
申请的初始 `allowed` 为 `false`，包含具体命令、工作目录、目标权限和所属 Agent，授权不跨工具调用保存。

独立审批包使用 `ctx.on('sandbox/approval', async (payload) => { ... })` 注册监听器。
