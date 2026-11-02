/**
 * 实现 Chat Completions 模型服务，通过 fetch 发送消息并返回 HTTP 响应。
 * 继承 Cordis Service 将实现注册为 ctx.llm，对外暴露 LlmService 接口。
 * @author VelinX
 * @date 2026-10-23
 */
import type { ToolDefinition } from 'agent-tools/src/type.ts'
import type { Agent } from 'agent/src/type.ts'
import type { LlmService, Message } from './type.ts'
import { HarnessError } from './error.ts'
import { Context, Service } from '@deepseek-ai/cordis'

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

  private apiKey = process.env.OPENAI_API_KEY
  private apiUrl = process.env.OPENAI_API_URL
  private model = process.env.OPENAI_MODEL

  private logger = this.ctx.logger('llm')
  /**
   * 创建模型服务，并注册到当前插件上下文。
   * @param ctx Cordis 提供的插件上下文。
   */
  constructor(ctx: Context) {
    super(ctx, 'llm')
  }

  /**
   * 使用环境变量配置的接口地址、密钥和模型发送非流式请求。
   * @param messages 按顺序发送给模型的对话消息。
   * @returns 未读取正文的 HTTP 响应，HTTP 错误状态也通过该响应返回。
   * @throws 未配置 OPENAI_API_URL 或网络请求失败时抛出错误。
   */
  async chat(agent: Agent, messages: Message[], tools: ToolDefinition[]): Promise<Response> {
    try {

      if (!this.apiUrl) {
        throw new HarnessError(
          'OPENAI_API_URL 还未配置',
          'LLM_CONFIG_ERROR',
        )
      }

      let json

      try {
        json = {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model: this.model,
            messages,
            tools,
            stream: false,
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

      // 原始返回报文
      const response = await fetch(this.apiUrl, json).catch(cause => {
        throw new HarnessError('模型请求失败', 'LLM_REQUEST_ERROR', { cause })
      })

      if (!response.ok) {
        throw new HarnessError(
          `模型请求失败：HTTP ${response.status}`,
          'LLM_HTTP_ERROR',
        )
      }

      await this.getLog(response, json)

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
   * 日志
   */
  protected async getLog(response: Response, json: any): Promise<void> {
      const data = await response.clone().json().catch(cause => {
        throw new HarnessError(
          '模型响应不是合法 JSON',
          'LLM_RESPONSE_ERROR',
          { cause },
        )
      })


      this.logger.debug(
        '发送 JSON：\n',
        JSON.stringify(JSON.parse(json.body), null, 2),
        '\n',
      )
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
