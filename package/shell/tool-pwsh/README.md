# tool-pwsh

注册 `pwsh` 工具。普通命令默认使用 `workspace-write`，不发起审批；工作目录由现有插件配置决定。

普通调用：

```json
{ "command": "Get-ChildItem" }
```

确认需要更宽权限时，模型显式申请：

```json
{
  "command": "Get-ChildItem",
  "sandbox_permissions": "danger-full-access",
  "justification": "说明该命令为什么需要沙箱外权限"
}
```

工具先触发 `sandbox/approval`，监听器写回 `allowed`、`reason`。默认拒绝；批准后只为当前命令使用原始启动参数。
没有监听器、审批拒绝、请求错误或上下文缺失时不启动该命令。下一次普通调用仍进入沙箱。
指定当前模式 `workspace-write` 不触发升级审批。

普通命令失败时返回原始退出码和输出，不自动提权或重跑。模型需根据实际错误确认沙箱限制，再显式申请同一命令重试，避免重复副作用。


## 外层取消

命令保留同步 `spawnSync` 执行方式，直接返回退出码、stdout 和 stderr。取消检查集中在 `agent-loop` 的 `preStep()`，工具内部不增加取消或事件等待逻辑。
