import type { LlmService ,Message } from "./type.ts";
import { Context, Service } from '@deepseek-ai/cordis'

declare module '@deepseek-ai/cordis' {
  interface Context {
    llm: ChatCompletionsLlmImpl
  }
}
export type { Message }
export default class ChatCompletionsLlmImpl extends Service implements LlmService {

  private apiKey = process.env.OPENAI_API_KEY
  private apiUrl = process.env.OPENAI_API_URL 
  private model = process.env.OPENAI_MODEL 

  constructor(ctx: Context) {
    super(ctx, 'llm')
  }

  async chat(messages: Message[]): Promise<Response> {
    const json = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: messages,
        stream: false
      })
    }
    if (!this.apiUrl) {
      throw new Error('OPENAI_API_URL is not configured')
    }
    const response = await fetch(this.apiUrl, json)

    return response
  }

}