/**
 * 实现单次对话编排：组合系统消息和用户输入，通过 LlmService 请求模型。
 * 从 JSON 响应中提取助手文字，并将实现注册为 ctx.agentLoop。
 * @author VelinX
 * @date 2026-10-23
 */
import 'llm'
import { Context, Service } from '@deepseek-ai/cordis'
import type { AgentLoopService } from './type.ts'
import type { Message } from 'llm'

declare module '@deepseek-ai/cordis' {
  /** 为 Cordis 上下文补充对话编排接口。 */
  interface Context {
    agentLoop: AgentLoopService
  }
}

/** 通过 LlmService 完成单次模型对话的接口实现。 */
export default class AgentLoopServiceImpl extends Service implements AgentLoopService {
  /**
   * 创建对话编排服务，并注册到当前上下文。
   * @param ctx Cordis 提供的插件上下文。
   */
  constructor(ctx: Context) {
    super(ctx, 'agentLoop')
  }

  /**
   * 添加系统提示并调用模型，提取响应中的助手回复。
   * @param prompt 用户输入的文本。
   * @returns 第一条模型回复的文本内容。
   */
  async chat(prompt:Message['content']): Promise<string> {
    //得到提示词
    const history = this.ctx.session.getHistory()
    const system = this.ctx.systemPrompt.assemble()

    // 组装提示词
    const systems: Message = { role: 'system', content: system }
    const user: Message = { role: 'user', content: prompt }
    const messages: Message[] = [systems, ...history, user]

    // 调用模型并处理响应
    const response = await this.ctx.llm.chat(messages)
    const data = await response.json()
    const assistant: Message = { role: 'assistant', content: data.choices[0].message.content }

    console.log('AgentLoopServiceImpl.chat: ', messages)

    this.ctx.session.append(user)
    this.ctx.session.append(assistant)
    
    return data.choices[0].message.content

  }
}
