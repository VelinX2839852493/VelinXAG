# cli

终端应用入口，负责启动应用、读取一条用户输入并打印助手回复。

- `src/index.ts`：通过 Node.js readline 读取输入，调用 `AgentLoopService.chat()`。
- `boot('cli')` 返回仍然存活的 Cordis 上下文；CLI 在 `finally` 中关闭输入并释放插件。
- 当前是单次问答，尚未实现连续输入或对话历史。

在仓库根目录执行 `pnpm install`，再执行 `pnpm startTest`。后者会加载根目录 `.env`。

依赖 `app-boot` 包，业务调用通过 `ctx.agentLoop` 接口完成。
