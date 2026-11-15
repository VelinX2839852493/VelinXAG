# approval

监听 `sandbox/approval`，复用当前 LLM 服务审批一次 `workspace-write` 到 `danger-full-access` 的升级申请。
普通工具和普通 PowerShell 调用不触发这个事件，也不会额外调用模型。

本包依赖 `llm` 和 `settings` 服务。审批前从 `settings.getSelectedOption('llm')` 读取当前连接，经来源无关的 `parseLlmConnection` 校验后，作为第四个参数传入 `llm.chat()`；LLM 不自行读取 settings。

申请携带命令、工作目录、调用 ID、目标模式和理由。模型只返回 `{ allowed: boolean, reason: string }`。
请求失败或响应格式无效时拒绝；批准后仅本次命令在沙箱外执行，不保存会话级放行。
这使用宿主进程已有的操作系统权限，不会取得管理员权限。

启动清单已经加载本包。审批请求不提供工具，不追加到主会话历史，也不输出主助手的流式内容。
审批由模型判断，仍需明确的用户任务和授权；本包不实现人工审批界面。

验证：`node --import=tsx --test package/approval/approval/test/escalation.test.ts`。
测试拦截模型请求与进程启动，检查执行策略，不运行真实越界命令。
