# llm

Chat Completions HTTP 服务，负责发送消息数组并返回原始响应。

## 接口与实现

- `src/type.ts` 定义消息、`LlmConnection` 与模型调用接口。包入口转导调用方使用的 `Message`、`LlmConnection`，`LlmService` 在包内使用。
- 默认导出的 `ChatCompletionsLlmImpl` 继承 Cordis `Service` 并实现 `LlmService`。
- 注册插件后通过 `ctx.llm: LlmService` 使用。
- 配置的读取与选择由调用方负责；本服务接收连接对象，不依赖 `settings`，也不读取配置文件或环境变量。
- `chat(agent, messages, tools, connection): Promise<Response>` 发送非流式请求；调用方读取 JSON 正文。
- `chatStream(agent, messages, tools, connection)` 发送 `stream: true` 请求，在本服务内完成解码、SSE 解析和消息拼接；接收期间推送 `agent/stream` 事件，结束后返回完整 assistant 消息。调用方无需读取 HTTP 正文。
- 两种接口均在请求参数序列化、网络或 HTTP 状态失败时抛出 `HarnessError`。

## 连接参数与外层配置

`LlmConnection` 包含 `apiUrl`、`model` 和 `apiKey`，作为每次调用的必填第四个参数传入。
本包导出的纯函数 `parseLlmConnection(value)` 将外部值校验为连接对象；它不读取 settings，也不管理当前选择。
外层可从文件配置、页面或其他来源取得值，校验一次后传入：

```ts
import { parseLlmConnection } from 'llm'

const connection = parseLlmConnection(ctx.settings.getSelectedOption('llm'))
await ctx.llm.chatStream(agent, messages, tools, connection)
```

当前应用由 `agent-loop`、`approval` 和 `compaction` 在各自调用模型前完成这一步。LLM 不需要知道值来自哪里。

当前应用在 settings 中采用以下结构：

| `llm` 分组字段 | 用途 |
| --- | --- |
| `active` | 当前选中的配置名称 |
| `profiles` | 按名称保存的多套接口配置 |

每套接口配置的字段：

| 字段 | 用途 |
| --- | --- |
| `apiUrl` | 完整的 Chat Completions 请求地址 |
| `apiKey` | 请求使用的 API 密钥 |
| `model` | 请求使用的模型标识 |

外层通过 `ctx.settings.getSelectedOption('llm')` 取得当前选择，再用 `parseLlmConnection` 校验 URL、模型及 Key，LLM 只使用传入的对象。
当前应用的配置文件默认是 `data/settings/settings.json`。可以保存多套配置，切换时只改 `active`；以下示例值不会自动写入用户文件：

```json
{
  "llm": {
    "active": "deepseek",
    "profiles": {
      "deepseek": {
        "apiUrl": "https://api.deepseek.com/chat/completions",
        "model": "your-deepseek-model",
        "apiKey": "your-deepseek-key"
      },
      "thirdparty": {
        "apiUrl": "https://gateway.example/v1/chat/completions",
        "model": "your-thirdparty-model",
        "apiKey": "your-thirdparty-key"
      }
    }
  }
}
```

## 切换配置

终端输入 `/llm` 查看列表，`*` 标记当前选择；输入 `/llm thirdparty` 切换到另一套已保存的配置，输入 `/llm deepseek` 切回。
程序内也可调用：

```ts
const options = ctx.settings.listOptions('llm')
ctx.settings.selectOption('llm', 'thirdparty')
```

settings 的 `selectOption` 只更新 `llm.active`，其余配置不会丢失。目标不存在时会报错并保留原选择；settings 不校验 LLM 字段，外层调用 `parseLlmConnection` 校验选中的连接配置。
配置组不存在时，`getSelectedOption` 返回 `undefined`。所有已保存的组必须有非空 `profiles` 和有效的 `active`；加载或保存无效组时直接报错，不会自动切到第一项。

选中的配置缺失，或 URL、模型、Key 不是非空字符串时，`parseLlmConnection` 抛出 `LLM_CONFIG_ERROR`，调用方不会发送请求。
通过 `ctx.settings.selectOption('llm', name)` 或 `ctx.settings.set('llm', value)` 修改后，外层下一次解析连接时使用新选择；正在处理的请求继续使用传入的连接对象。
手工编辑文件后重启应用，保存的选择会在重启后保留。
存储路径由 bundle 中 settings 插件的 `config.path` 指定，LLM 的 URL、模型、Key 不放在 YAML 中。

本服务不会自动重试。流式响应不能使用 `response.json()` 读取；同一响应正文只能消费一次。

外层取消由 `agent-loop` 处理；本服务完成当前请求和流式读取，返回后由循环决定是否继续。

发送阶段的网络失败使用 `LLM_NETWORK_ERROR`；HTTP 429、502、503、504 使用 `LLM_TEMPORARY_HTTP_ERROR`，其他 HTTP 错误使用 `LLM_HTTP_ERROR`。
本服务只分类错误，不自行重试；主对话的重试由 `agent-loop` 和独立 `llm-retry` 插件协作处理。流式读取中途异常不自动重试。
