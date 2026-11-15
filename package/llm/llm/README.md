# llm

Chat Completions HTTP 服务，负责发送消息数组并返回原始响应。

## 接口与实现

- `src/type.ts` 定义 `Message` 与 `LlmService`。包入口仅转导 `agent-loop` 实际使用的 `Message`，`LlmService` 在包内使用。
- 默认导出的 `ChatCompletionsLlmImpl` 继承 Cordis `Service` 并实现 `LlmService`。
- 注册插件后通过 `ctx.llm: LlmService` 使用。
- `chat(agent, messages, tools): Promise<Response>` 发送非流式请求；调用方读取 JSON 正文。
- `chatStream(agent, messages, tools)` 发送 `stream: true` 请求，在本服务内完成解码、SSE 解析和消息拼接；接收期间推送 `agent/stream` 事件，结束后返回完整 assistant 消息。调用方无需读取 HTTP 正文。
- 两种接口均在未配置接口地址、网络失败或 HTTP 状态非成功时抛出 `HarnessError`。

## settings 配置

| `llm` 分组字段 | 用途 |
| --- | --- |
| `apiUrl` | 完整的 Chat Completions 请求地址 |
| `apiKey` | 请求使用的 API 密钥 |
| `model` | 请求使用的模型标识 |

本服务声明 `static inject = ['settings']`，每次请求通过 `ctx.settings.get('llm')` 读取上述字段，不读取环境变量。
默认填写到 `data/settings/settings.json`，结构示例如下；示例值不会自动写入用户文件：

```json
{
  "llm": {
    "apiUrl": "https://example.com/v1/chat/completions",
    "model": "your-model",
    "apiKey": "your-api-key"
  }
}
```

配置缺失或字段不是非空字符串时抛出 `LLM_CONFIG_ERROR`，不会发送请求。
通过 `ctx.settings.set('llm', value)` 修改后，下次请求立即生效；手工编辑文件后重启应用。
存储路径由 bundle 中 settings 插件的 `config.path` 指定，LLM 的 URL、模型、Key 不放在 YAML 中。

本服务不会自动重试。流式响应不能使用 `response.json()` 读取；同一响应正文只能消费一次。

外层取消由 `agent-loop` 处理；本服务完成当前请求和流式读取，返回后由循环决定是否继续。

发送阶段的网络失败使用 `LLM_NETWORK_ERROR`；HTTP 429、502、503、504 使用 `LLM_TEMPORARY_HTTP_ERROR`，其他 HTTP 错误使用 `LLM_HTTP_ERROR`。
本服务只分类错误，不自行重试；主对话的重试由 `agent-loop` 和独立 `llm-retry` 插件协作处理。流式读取中途异常不自动重试。
