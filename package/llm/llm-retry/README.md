# llm-retry

监听 `agent/request-error`，为 `LLM_NETWORK_ERROR` 和 `LLM_TEMPORARY_HTTP_ERROR` 提供最多两次重试，等待分别为 1 秒、2 秒。一项模型请求最多发送三次。

插件只负责决定和等待，返回 `{ kind: 'retry' }` 后，由 `agent-loop` 的 `step()` 使用同一份消息和工具定义再次请求模型。没有加载插件时，原始错误直接向外传递。

配置、参数、权限和其他普通错误不重试；流式读取中途失败也不自动重试。助手消息保存和工具执行位于请求重试循环之后，工具异常不会触发模型重试。

取消仍由 `preStep()` 检查，重试等待和请求内部不新增取消处理。

验证：在仓库根目录运行 `node --import=tsx --test package/llm/llm-retry/test/retry.test.ts package/llm/llm/test/request-errors.test.ts`，使用本地模型桩、测试时钟与本地 HTTP 服务检查重试边界。
