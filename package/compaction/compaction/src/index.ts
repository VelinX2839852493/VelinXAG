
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

        context.on('agent/pre-step', async (payload) => {
            payload.memory = await this.compactIfNeeded(payload.agent)
        })
    }

    async compactIfNeeded(agent: Agent): Promise<Message[]> {
        let characters = 0

        const history = agent.session.getHistory()
        const options = [agent.session.requestHeader(), ...history]
        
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

        console.log('消息条数：', options.length)
        console.log('估算文本 token 数：', estimatedTokens)

        // 未超过阈值，返回全部历史。
        if (estimatedTokens <= 500000) {
            return history.slice()
        }

        // 超过阈值，先定位最近 20 条消息的起点。
        let start = Math.max(0, history.length - 20)
        // 工具结果不能脱离前面的 assistant 工具调用。
        while (start > 0 && history[start]?.role === 'tool') {
            start--
        }
        
        return history.slice(start)
    }

}