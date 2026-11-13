
/**
 * 在上下文超过阈值时总结旧历史，同步持久化与内存会话。
 * @author VelinX
 * @date 2026-11-13
 */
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

    static inject = ['llm', 'sessionPersistence']

    constructor(context: Context) {
        super(context, "compaction");

        context.on('agent/pre-step', async (payload) => {
            payload.memory = await this.compactIfNeeded(payload.agent)
        })
    }

    /**
     * 检查上下文并按需压缩。
     * @param agent 当前 Agent，提供会话及持久化标识。
     * @returns 当前可用于模型请求的完整历史或压缩历史。
     */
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
        
        if (start === 0) return history.slice()
        const summary = await this.summarize(agent, history.slice(0, start))

        const memory: Message[] = [
            {
                role: 'system',
                content: `历史摘要：\n${summary}`,
            },
            ...history.slice(start),
        ]

        await this.ctx.sessionPersistence.overwrite(agent.sessionId, memory)
        agent.session.restore(memory)

        return memory
    }

    /**
     * 调用模型，将旧消息总结为摘要字符串。
     * @param agent 当前 Agent，提供模型配置。
     * @param messages 需要汇总的旧历史。
     * @returns 模型生成的摘要正文。
     */
    private async summarize(agent: Agent, messages: Message[]): Promise<string> {
        const response = await this.ctx.llm.chat(agent, [
            {
                role: 'system',
                content: '总结以下对话，保留关键事实、用户要求、已完成事项和待办任务，只输出摘要。',
            },
            {
                role: 'user',
                content: JSON.stringify(messages),
            },
        ], [])

        const data = await response.json()

        return data.choices[0].message.content
    }

}
