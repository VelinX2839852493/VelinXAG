# cli

终端应用入口，负责启动应用、恢复会话、连续读取用户输入并打印流式回复。

- `src/index.ts` 使用 `ctx.agentLoop.create()` 创建 Agent，通过 `followup()` 入队，再用 `whenIdle()` 等待任务收尾。
- 运行时按 `Ctrl+C` 请求取消当前轮，并默认清空待处理输入；取消状态在下一次 `preStep()` 检查时生效，再次按键不会重复请求取消。停止后可继续提问。
- `step()` 保留原有模型和工具执行流程，不增加逐工具取消判断或补造结果。
- PowerShell 保留同步执行方式，命令运行期间 Node.js 不处理按键事件；取消在事件恢复处理后的循环边界生效。
- 空闲时按 `Ctrl+C` 或关闭输入退出。CLI 等待当前任务结束后释放应用插件。

在仓库根目录执行 `pnpm install`，在 `data/settings/settings.json` 的 `llm.profiles` 中按名称保存多套 `apiUrl`、`model` 和 `apiKey`，通过 `llm.active` 指定当前配置，再执行 `pnpm startTest`。
settings 文件不存在时首次启动会创建空文件。`.env` 继续用于 SystemPrompt、LOG_LEVEL 等其他环境配置，LLM 统一使用 `ctx.settings`。

- 输入 `/llm` 列出已保存的配置，`*` 标记当前选择。
- 输入 `/llm 配置名称` 切换接口并保存选择，下次请求生效，其他配置保留。
- 两个命令分别调用 `ctx.settings.listOptions('llm')` 和 `ctx.settings.selectOption('llm', name)`，配置管理不经过 LLM 服务。
- 配置结构与多套接口示例见 `package/llm/llm/README.md`。

依赖 `app-boot` 包，业务调用通过 `ctx.agentLoop` 接口完成。
