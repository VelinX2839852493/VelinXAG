/**
 * 实现 Chat Completions 模型服务，通过 fetch 发送消息并返回 HTTP 响应。
 * 继承 Cordis Service 将实现注册为 ctx.llm，对外暴露 LlmService 接口。
 * 连接参数由调用方传入，本服务不读取配置来源，仅负责请求及流式响应处理。
 * 流式响应按 SSE 事件组装，校验结束原因后才返回完整助手消息。
 * @author VelinX
 * @date 2026-11-17
 */
import type { ToolDefinition } from 'agent-tools/src/type.ts'
import type { Agent, StreamDelta } from 'agent'
import type { LlmConnection, LlmService, Message } from './type.ts'
import { HarnessError } from './error.ts'
import { Context, Service } from '@deepseek-ai/cordis'

export type { ToolDefinition } from 'agent-tools/src/type.ts'
export type { LlmConnection, Message } from './type.ts'
export { HarnessError } from './error.ts'
export { parseLlmConnection } from './connection.ts'
export { testLlmConnection, type LlmConnectionTestResult } from './test.ts'

/** 本次流式请求的组装状态，仅在模型适配层使用。 */
interface StreamState {
  content: string
  reasoningContent: string
  toolCalls: Map<number, NonNullable<Message['tool_calls']>[number]>
  finishReason: 'stop' | 'tool_calls' | undefined
  usage: unknown
}

declare module '@deepseek-ai/cordis' {
  /** 为 Cordis 上下文补充模型服务接口。 */
  interface Context {
    llm: LlmService
  }
}

/** LlmService 的 Chat Completions HTTP 实现。 */
export default class ChatCompletionsLlmImpl extends Service implements LlmService {
  private logger = this.ctx.logger('llm')
  /**
   * 创建模型服务，并注册到当前插件上下文。
   * @param ctx Cordis 提供的插件上下文。
   */
  constructor(ctx: Context) {
    super(ctx, 'llm')
  }

  /**
   * 使用调用方提供的连接配置发送非流式请求。
   * @param messages 按顺序发送给模型的对话消息。
   * @param connection 调用方已经解析的 URL、模型名和 Key。
   * @returns 未读取正文的 HTTP 响应，非成功 HTTP 状态会抛出错误。
   * @throws 请求序列化、网络请求或 HTTP 状态失败时抛出错误。
   */
  chat(agent: Agent, messages: Message[], tools: ToolDefinition[], connection: LlmConnection): Promise<Response> {
    return this.request(agent, messages, tools, connection, false)
  }

  /**
   * 发送流式请求，逐段推送 agent/stream 事件，结束后返回完整助手消息。
   * @param connection 调用方已经解析的 URL、模型名和 Key。
   * @returns 拼接完成的正文、思考和工具调用。
   */
  async chatStream(agent: Agent, messages: Message[], tools: ToolDefinition[], connection: LlmConnection): Promise<Message & { content: string }> {
    const response = await this.request(agent, messages, tools, connection, true)
    return this.readStream(agent, response)
  }

  /**
   * 根据流式开关发送模型请求，统一处理网络和 HTTP 错误。
   * @param agent 当前 Agent，提供思考强度。
   * @param messages 本次请求消息。
   * @param tools 本次请求可用的工具定义。
   * @param connection 调用方已经解析的连接参数。
   * @param stream 是否使用流式响应。
   * @returns 尚未读取正文的 HTTP 响应。
   */
  private async request(agent: Agent, messages: Message[], tools: ToolDefinition[], connection: LlmConnection, stream: boolean): Promise<Response> {
    try {
      const { apiUrl, model, apiKey } = connection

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


  /**
   * 读取 SSE 并推送增量，完成校验后返回助手消息。
   * @param agent 当前 Agent，提供流式事件所属会话。
   * @param response 成功的流式 HTTP 响应。
   * @returns 完整助手消息；协议或完整性错误抛出 HarnessError。
   */
  private async readStream(agent: Agent, response: Response): Promise<Message & { content: string }> {
    const state: StreamState = {
      content: '',
      reasoningContent: '',
      toolCalls: new Map(),
      finishReason: undefined,
      usage: undefined,
    }

    for await (const data of this.readSseEvents(response)) {
      if (data.trim() === '[DONE]') break
      if (data.trim() === '') continue
      this.processStreamData(agent, data, state)
    }

    const assistant = this.completeStream(state)
    await this.getLog({
      choices: [{ message: assistant, finish_reason: state.finishReason }],
      usage: state.usage,
    })
    return assistant
  }

  /**
   * 解码响应字节，按空行分隔 SSE 事件并合并同一事件的 data 行。
   * @param response 待读取的流式响应。
   * @returns 逐事件的 data 文本；读取异常保持原样，提前结束迭代会关闭读取。
   */
  private async *readSseEvents(response: Response): AsyncGenerator<string> {
    if (!response.body) {
      throw new HarnessError('模型响应没有流式正文', 'LLM_RESPONSE_INCOMPLETE')
    }
    let pendingText = ''
    let dataLines: string[] = []

    // TextDecoderStream 保留跨网络块的 UTF-8 字节，避免截断中文。
    for await (const text of response.body.pipeThrough(new TextDecoderStream())) {
      pendingText += text
      const trailingCr = pendingText.endsWith('\r')
      const lines = pendingText.split(/\r\n|\r|\n/)
      pendingText = lines.pop()!
      // 末尾 CR 可能是下一块 CRLF 的前半部分，连同该行一起留到下次。
      if (trailingCr) pendingText = lines.pop()! + '\r'

      for (const line of lines) {
        if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).replace(/^ /, ''))
        } else if (line === '' && dataLines.length > 0) {
          const data = dataLines.join('\n')
          dataLines = []
          yield data
        }
      }
    }

    // 兼容 EOF 时末行或事件没有最后一个换行，但仍须通过完成校验。
    const lastLine = pendingText.replace(/\r$/, '')
    if (lastLine.startsWith('data:')) dataLines.push(lastLine.slice(5).replace(/^ /, ''))
    if (dataLines.length > 0) yield dataLines.join('\n')
  }

  /**
   * 校验一个 JSON 事件并累加正文、思考、工具调用和结束原因。
   * @param agent 流式事件所属 Agent。
   * @param data 单个 SSE 事件的完整 data 文本。
   * @param state 当前请求的组装状态，原地更新。
   * @returns 无；只包装协议错误，事件监听器异常继续向外传播。
   */
  private processStreamData(agent: Agent, data: string, state: StreamState): void {
    let parsed: unknown
    try {
      parsed = JSON.parse(data)
    } catch (cause) {
      throw new HarnessError('模型流式数据不是合法 JSON', 'LLM_RESPONSE_ERROR', { cause })
    }
    if (!parsed || typeof parsed !== 'object' || !('choices' in parsed) || !Array.isArray(parsed.choices)) {
      throw new HarnessError('模型流式数据缺少 choices 数组', 'LLM_RESPONSE_ERROR')
    }
    if ('usage' in parsed) state.usage = parsed.usage
    const choice: unknown = parsed.choices[0]
    if (choice === undefined) return
    if (!choice || typeof choice !== 'object' || Array.isArray(choice)) {
      throw new HarnessError('模型流式 choice 格式无效', 'LLM_RESPONSE_ERROR')
    }

    const alreadyFinished = state.finishReason !== undefined
    const finishReason = 'finish_reason' in choice ? choice.finish_reason : undefined
    if (finishReason != null) {
      if (typeof finishReason !== 'string') {
        throw new HarnessError('模型结束原因格式无效', 'LLM_RESPONSE_ERROR')
      }
      if (alreadyFinished && state.finishReason !== finishReason) {
        throw new HarnessError('模型返回了矛盾的结束原因', 'LLM_RESPONSE_ERROR')
      }
      switch (finishReason) {
        case 'stop':
        case 'tool_calls':
          state.finishReason = finishReason
          break
        case 'length':
          throw new HarnessError('模型输出达到长度上限，本次回复未完成', 'LLM_OUTPUT_TRUNCATED')
        case 'content_filter':
          throw new HarnessError('模型输出被内容过滤终止', 'LLM_CONTENT_FILTERED')
        default:
          throw new HarnessError(`模型返回了未知的结束原因：${String(finishReason)}`, 'LLM_RESPONSE_ERROR')
      }
    }

    const rawDelta = 'delta' in choice ? choice.delta : undefined
    if (rawDelta == null) return
    if (typeof rawDelta !== 'object' || Array.isArray(rawDelta)) {
      throw new HarnessError('模型流式 delta 格式无效', 'LLM_RESPONSE_ERROR')
    }
    const delta = rawDelta as StreamDelta
    if ((delta.content != null && typeof delta.content !== 'string')
      || (delta.reasoning_content != null && typeof delta.reasoning_content !== 'string')
      || (delta.tool_calls != null && !Array.isArray(delta.tool_calls))) {
      throw new HarnessError('模型流式增量字段格式无效', 'LLM_RESPONSE_ERROR')
    }
    if (alreadyFinished && (delta.content || delta.reasoning_content || delta.tool_calls?.length)) {
      throw new HarnessError('模型结束后仍返回内容增量', 'LLM_RESPONSE_ERROR')
    }
    state.content += delta.content ?? ''
    state.reasoningContent += delta.reasoning_content ?? ''

    for (const toolDelta of delta.tool_calls ?? []) {
      if (!toolDelta || typeof toolDelta !== 'object' || !Number.isSafeInteger(toolDelta.index) || toolDelta.index < 0
        || (toolDelta.id != null && typeof toolDelta.id !== 'string')
        || (toolDelta.function != null && (typeof toolDelta.function !== 'object' || Array.isArray(toolDelta.function)))
        || (toolDelta.function?.name != null && typeof toolDelta.function.name !== 'string')
        || (toolDelta.function?.arguments != null && typeof toolDelta.function.arguments !== 'string')
        || ('type' in toolDelta && toolDelta.type !== 'function')) {
        throw new HarnessError('模型工具调用增量格式无效', 'LLM_RESPONSE_ERROR')
      }
      let toolCall = state.toolCalls.get(toolDelta.index)
      if (!toolCall) {
        toolCall = { id: '', type: 'function', function: { name: '', arguments: '' } }
        state.toolCalls.set(toolDelta.index, toolCall)
      }
      toolCall.id += toolDelta.id ?? ''
      toolCall.function.name += toolDelta.function?.name ?? ''
      toolCall.function.arguments += toolDelta.function?.arguments ?? ''
    }
    this.ctx.emit('agent/stream', { sessionId: agent.sessionId, delta })
  }

  /**
   * 核对正常结束原因与消息类型，只返回可保存和执行的完整助手消息。
   * @param state 已接收完毕的流式组装状态。
   * @returns 完整助手消息；工具参数 JSON 仍由工具执行边界解析。
   */
  private completeStream(state: StreamState): Message & { content: string } {
    if (state.finishReason === undefined) {
      throw new HarnessError('模型响应缺少正常结束原因，本次回复未完成', 'LLM_RESPONSE_INCOMPLETE')
    }
    const calls = [...state.toolCalls.entries()].sort(([left], [right]) => left - right)
    if (state.finishReason === 'stop') {
      if (calls.length > 0 || state.content.trim() === '') {
        throw new HarnessError('模型正常结束但正文为空或仍包含工具调用', 'LLM_RESPONSE_ERROR')
      }
    } else {
      if (calls.length === 0) {
        throw new HarnessError('模型以工具调用结束但未提供工具调用', 'LLM_RESPONSE_ERROR')
      }
      const ids = new Set<string>()
      for (const [position, [index, call]] of calls.entries()) {
        if (index !== position || !call.id.trim() || !call.function.name.trim() || ids.has(call.id)) {
          throw new HarnessError('模型工具调用的索引、ID 或名称不完整', 'LLM_RESPONSE_ERROR')
        }
        ids.add(call.id)
      }
    }

    const assistant: Message & { content: string } = { role: 'assistant', content: state.content }
    if (state.reasoningContent) assistant.reasoning_content = state.reasoningContent
    if (calls.length > 0) assistant.tool_calls = calls.map(([, call]) => call)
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

      //兼容第三方缓存log
      const usage = data?.usage
      const promptTokens = usage?.prompt_tokens
      const hitTokens = usage?.prompt_cache_hit_tokens ?? usage?.prompt_tokens_details?.cached_tokens
      const missTokens =
        usage?.prompt_cache_miss_tokens ??
        (typeof promptTokens === 'number' && typeof hitTokens === 'number'
          ? promptTokens - hitTokens
          : undefined)

      this.logger.info('模型缓存统计：', {
        输入token: promptTokens,
        命中token: hitTokens,
        未命中token: missTokens,
        命中率:
          typeof hitTokens === 'number' && typeof promptTokens === 'number' && promptTokens > 0
            ? `${((hitTokens / promptTokens) * 100).toFixed(2)}%`
            : '暂无数据',
      })
    }
  }
}
