# agent-tools

通过 `append()` 注册工具，通过 `assemble()` 提供模型工具定义，通过 `execute()` 执行工具。

`ToolRunContext` 是宿主执行上下文，不属于模型参数：`id` 为会话 ID，`agent` 为当前 Agent，`callId` 为当前工具调用 ID。
`agent-loop` 传递这些信息，供终端工具发起带用户上下文的沙箱升级审批。
普通工具仍可直接调用；没有 Agent 或调用 ID 的直接调用不能申请越界执行。

工具按原有流程执行并返回真实结果，本步的工具顺序保持不变；下一步能否进入由 `agent-loop` 的 `preStep()` 检查。
