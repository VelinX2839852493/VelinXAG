
/**
 * 在上下文超过阈值时总结旧历史，同步持久化与内存会话。
 * 在附件展开前将系统提示、历史和本步工具定义交给计量服务。
 * @author VelinX
 * @date 2026-11-15
 */
import type { CompactionService } from "./type.ts"
import { Context, Service } from '@deepseek-ai/cordis'
import type { Agent } from "agent";
import { parseLlmConnection, type Message, type ToolSchema } from "llm";
import type {} from 'token-meter'
import type {} from 'settings'

declare module '@deepseek-ai/cordis' {
    /** 为 Cordis 上下文补充对话编排接口。 */
    interface Context {
        compaction: CompactionService
    }
}

export default class CompactionServiceImpl extends Service implements CompactionService {

    static inject = ['llm', 'sessionPersistence', 'tokenMeter', 'settings']

    constructor(context: Context) {
        super(context, "compaction");

        // 先压缩本地历史，再由后续监听器展开保留的附件。
        context.on('agent/pre-step', async (payload) => {
            payload.memory = await this.compactIfNeeded(payload.agent, payload.tools)
        }, { prepend: true })
    }

    /**
     * 检查上下文并按需压缩。
     * @param agent 当前 Agent，提供会话及持久化标识。
     * @param tools 本步发送的工具定义，省略时按无工具处理。
     * @returns 当前可用于模型请求的完整历史或压缩历史。
     */
    async compactIfNeeded(agent: Agent, tools: readonly ToolSchema[] = []): Promise<Message[]> {
        const history = agent.session.getHistory()
        const options = [agent.session.requestHeader(), ...history]
        const estimatedTokens = this.ctx.tokenMeter.measure(options, tools)

        console.log('消息条数：', options.length)
        console.log('估算输入 token 数：', estimatedTokens)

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
     * @param agent 当前 Agent，提供会话标识和思考强度。
     * @param messages 需要汇总的旧历史。
     * @returns 模型生成的摘要正文。
     */
    private async summarize(agent: Agent, messages: Message[]): Promise<string> {
        const connection = parseLlmConnection(this.ctx.settings.getSelectedOption('llm'))
        const response = await this.ctx.llm.chat({
          connection,
          reasoningEffort: agent.think,
          tools: [],
          messages: [
              {
                  role: 'system',
                  content: '总结以下对话，保留关键事实、用户要求、已完成事项和待办任务，只输出摘要。',
              },
              {
                  role: 'user',
                  content: JSON.stringify(messages),
              },
          ],
        })

        const data = await response.json()

        return data.choices[0].message.content
    }

}
