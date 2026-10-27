
import type { CompactionService } from "./type.ts"
import { Context, Service } from '@deepseek-ai/cordis'
import type { Agent } from "agent";
import type { Message } from "llm";

declare module '@deepseek-ai/cordis' {
  /** 为 Cordis 上下文补充对话编排接口。 */
  interface Context {
    compaction: CompactionService
  }
}

export default class CompactionServiceImpl extends Service implements CompactionService {

    static inject = ['llm']
    constructor(context: Context) {
        super(context, "compaction");
    }

    async compactIfNeeded(agent: Agent): Promise<boolean> {
        let characters = 0

        const options = [agent.session.requestHeader(), ...agent.session.getHistory()]
        
        for (const message of options) {
            if (typeof message.content === 'string') {
                characters += message.content.length
            } else {
                for (const part of message.content) {
                    if (part.type === 'text') {
                        characters += part.text.length
                    }
                }
            }
            characters += message.reasoning_content?.length ?? 0
            if (message.tool_calls?.length) {
                characters += JSON.stringify(message.tool_calls).length
            }
        }


        const estimatedTokens =
            Math.ceil(characters / 4) + options.length * 4

        if (estimatedTokens > 500000) {
            console.log('消息条数：', options.length)
            console.log('估算文本 token 数：', estimatedTokens)
            return true
        }
        console.log('消息条数：', options.length)
        console.log('估算文本 token 数：', estimatedTokens)

        // 这里只统计，还没有执行压缩。
        return false
    }

}