/**
 * 实现 Chat Completions 模型服务，通过 fetch 发送消息并返回 HTTP 响应。
 * 继承 Cordis Service 将实现注册为 ctx.llm，对外暴露 LlmService 接口。
 * @author VelinX
 * @date 2026-10-23
 */
import type { ToolDefinition } from 'agent-tools/src/type.ts'
import type { LlmService, Message } from './type.ts'
import { Context, Service } from '@deepseek-ai/cordis'

declare module '@deepseek-ai/cordis' {
  /** 为 Cordis 上下文补充模型服务接口。 */
  interface Context {
    llm: LlmService
  }
}
export type { Message } from './type.ts'

/** LlmService 的 Chat Completions HTTP 实现。 */
export default class ChatCompletionsLlmImpl extends Service implements LlmService {

  private apiKey = process.env.OPENAI_API_KEY
  private apiUrl = process.env.OPENAI_API_URL
  private model = process.env.OPENAI_MODEL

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
  async chat(messages: Message[], tools: ToolDefinition[]): Promise<Response> {
    const json = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: messages,
        tools,
        stream: false
      })
    }
    if (!this.apiUrl) {
      throw new Error('OPENAI_API_URL is not configured')
    }
    const response = await fetch(this.apiUrl, json)

    // console.log(
    //   '发送 JSON：\n',
    //   JSON.stringify(JSON.parse(json.body), null, 2),
    //   '\n',
    // )
    // const responseData = await response.clone().json()

    // console.log(
    //   '返回 JSON：\n',
    //   JSON.stringify(responseData, null, 2),
    //   '\n',)

    return response
  }

}
