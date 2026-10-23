import type { LlmService } from "./type.ts";
import { Context, Service } from '@deepseek-ai/cordis'

declare module '@deepseek-ai/cordis' {
  interface Context {
    llm: ChatCompletionsLlmImpl
  }
}

export default class ChatCompletionsLlmImpl extends Service implements LlmService {

    constructor(ctx: Context) {
        super(ctx, 'llm')
    }

    chat(compose: string): string {
        return `收到：${compose}`
    }

}