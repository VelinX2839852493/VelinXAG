/**
 * 实现 Chat Completions 模型服务，通过 fetch 发送消息并返回 HTTP 响应。
 * 继承 Cordis Service 将实现注册为 ctx.llm，对外暴露 LlmService 接口。
 * 请求配置统一从 ctx.settings 的 llm 分组读取。
 * @author VelinX
 * @date 2026-11-15
 */
import type { ToolDefinition } from 'agent-tools/src/type.ts'
import type { Agent, StreamDelta } from 'agent'
import type { LlmService, Message } from './type.ts'
import { HarnessError } from './error.ts'
import { Context, Service } from '@deepseek-ai/cordis'
import type {} from 'settings'

export type { Message } from './type.ts'
export { HarnessError } from './error.ts'

declare module '@deepseek-ai/cordis' {
  /** 为 Cordis 上下文补充模型服务接口。 */
  interface Context {
    llm: LlmService
  }
}

/** LlmService 的 Chat Completions HTTP 实现。 */
export default class ChatCompletionsLlmImpl extends Service implements LlmService {
  static inject = ['settings']

  private logger = this.ctx.logger('llm')
  /**
   * 创建模型服务，并注册到当前插件上下文。
   * @param ctx Cordis 提供的插件上下文。
   */
  constructor(ctx: Context) {
    super(ctx, 'llm')
  }

  /**
   * 使用 settings 中配置的接口地址、密钥和模型发送非流式请求。
   * @param messages 按顺序发送给模型的对话消息。
   * @returns 未读取正文的 HTTP 响应，非成功 HTTP 状态会抛出错误。
   * @throws llm 配置缺失或无效，以及网络请求失败时抛出错误。
   */
  chat(agent: Agent, messages: Message[], tools: ToolDefinition[]): Promise<Response> {
    return this.request(agent, messages, tools, false)
  }

  /**
   * 发送流式请求，逐段推送 agent/stream 事件，结束后返回完整助手消息。
   * @returns 拼接完成的正文、思考和工具调用。
   */
  async chatStream(agent: Agent, messages: Message[], tools: ToolDefinition[]): Promise<Message & { content: string }> {
    const response = await this.request(agent, messages, tools, true)
    return this.readStream(agent, response)
  }

  /** 根据流式开关发送模型请求，统一处理配置、网络和 HTTP 错误。 */
  private async request(agent: Agent, messages: Message[], tools: ToolDefinition[], stream: boolean): Promise<Response> {
    try {

      const config = this.ctx.settings.get('llm')
      if (!config || typeof config !== 'object' || Array.isArray(config)) {
        throw new HarnessError(
          '请在 settings 文件中配置 llm 分组：apiUrl、model、apiKey',
          'LLM_CONFIG_ERROR',
        )
      }
      const { apiUrl, model, apiKey } = config
      if (
        typeof apiUrl !== 'string' || !apiUrl.trim() ||
        typeof model !== 'string' || !model.trim() ||
        typeof apiKey !== 'string' || !apiKey.trim()
      ) {
        throw new HarnessError(
          'llm.apiUrl、llm.model、llm.apiKey 必须是非空字符串',
          'LLM_CONFIG_ERROR',
        )
      }

      let json

      try {
        json = {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages,
            tools,
            stream,
            reasoning_effort: agent.think,
          }),
        }
      } catch (cause) {
        throw new HarnessError(
          '模型请求参数序列化失败',
          'LLM_REQUEST_ERROR',
          { cause },
        )
      }

      this.logger.debug(
        '发送 JSON：\n',
        JSON.stringify(JSON.parse(json.body), null, 2),
        '\n',)

      // 原始返回报文
      const response = await fetch(apiUrl, json).catch(cause => {
        throw new HarnessError('模型网络请求失败', 'LLM_NETWORK_ERROR', { cause })
      })

      if (!response.ok) {
        // 错误正文可能是 JSON 或普通文本，保留下来才能定位被拒绝的原因。
        const detail = await response.text().catch(() => '无法读取错误响应正文')
        const message = `模型请求失败：HTTP ${response.status}${detail ? `\n${detail}` : ''}`
        this.logger.error(message)
        throw new HarnessError(
          message,
          [429, 502, 503, 504].includes(response.status) ? 'LLM_TEMPORARY_HTTP_ERROR' : 'LLM_HTTP_ERROR',
        )
      }

      // 非流式：先解析响应，再交给 getLog。
      if (!stream) {
        const data = await response.clone().json()
        await this.getLog(data)
      }

      return response

    } catch (cause) {
      if (cause instanceof HarnessError) throw cause

      throw new HarnessError(
        'LLM 执行失败',
        'LLM_INTERNAL_ERROR',
        { cause },
      )
    }
  }


  /** 读取 SSE，推送增量，并拼接成完整助手消息。 */
  private async readStream(agent: Agent, response: Response): Promise<Message & { content: string }> {
    let content = ''
    let usage: unknown
    let reasoningContent = ''
    const toolCalls: Message['tool_calls'] = []
    let pendingText = ''

    // 将响应字节解码成文字；中文被拆到不同网络块时也能正常拼接。
    const textStream = response.body!.pipeThrough(new TextDecoderStream())
    for await (const text of textStream) {
      pendingText += text

      // 最后一行可能还没收齐，留到下次；其余完整行现在处理。
      const lines = pendingText.split('\n')
      pendingText = lines.pop()!

      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        const data = line.slice(5).trim() // 去掉开头的 data:
        if (data === '[DONE]') continue

        const result: {
          choices: { delta: StreamDelta }[]
          usage?: unknown
        } = JSON.parse(data)

        // 放在判断 delta 之前，用量事件可能没有正文。
        if (result.usage) {
          usage = result.usage
        }

        const delta = result.choices[0]?.delta
        if (!delta) continue

        // 累加这次收到的思考和正文，同时交给调用方显示。
        reasoningContent += delta.reasoning_content ?? ''
        content += delta.content ?? ''

        // 同一次工具调用的参数也会分段返回，按 index 找到它并继续拼接。
        for (const toolDelta of delta.tool_calls ?? []) {
          let toolCall = toolCalls[toolDelta.index]
          if (!toolCall) {
            toolCall = {
              id: '',
              type: 'function',
              function: { name: '', arguments: '' },
            }
            toolCalls[toolDelta.index] = toolCall
          }
          toolCall.id += toolDelta.id ?? ''
          toolCall.function.name += toolDelta.function?.name ?? ''
          toolCall.function.arguments += toolDelta.function?.arguments ?? ''
        }
        this.ctx.emit('agent/stream', { sessionId: agent.sessionId, delta })
      }
    }

    // 接收完毕后，组装一条完整的助手消息再保存。
    const assistant: Message & { content: string } = { role: 'assistant', content }
    if (reasoningContent) assistant.reasoning_content = reasoningContent
    if (toolCalls.length > 0) assistant.tool_calls = toolCalls


    // 流式：readStream 已经解析、组装好了，直接交给 getLog。
    await this.getLog({
      choices: [{ message: assistant }],
      usage, // 从流事件中收集的用量。
    })

    return assistant
  }


  /**
   * 日志
   */
  protected async getLog(data: any): Promise<void> {
    {
      // const data = await response.clone().json().catch(cause => {
      //   throw new HarnessError(
      //     '模型响应不是合法 JSON',
      //     'LLM_RESPONSE_ERROR',
      //     { cause },
      //   )
      // })


      this.logger.debug(
        '返回 JSON：\n',
        JSON.stringify(data, null, 2),
        '\n',
      )


      const usage = data?.usage
      this.logger.info('模型缓存统计：', {
        输入token: usage?.prompt_tokens,
        命中token: usage?.prompt_cache_hit_tokens,
        未命中token: usage?.prompt_cache_miss_tokens,
        命中率:
          typeof usage?.prompt_cache_hit_tokens === 'number' &&
            usage.prompt_tokens > 0
            ? `${((usage.prompt_cache_hit_tokens / usage.prompt_tokens) * 100).toFixed(2)}%`
            : '暂无数据',
      })
    }
  }
}
