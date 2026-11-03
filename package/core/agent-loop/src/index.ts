/**
 * 实现单次对话编排：组合系统消息和用户输入，通过 LlmService 请求模型。
 * 从 JSON 响应中提取助手文字，并将实现注册为 ctx.agentLoop。
 * @author VelinX
 * @date 2026-10-23
 */

import { Context, Service } from '@deepseek-ai/cordis'
import type { AgentLoopService, PreparedStep } from './type.ts'
import type { Message } from 'llm'
import  { HarnessError } from 'llm'
import type { Agent } from "agent"


declare module '@deepseek-ai/cordis' {
  /** 为 Cordis 上下文补充对话编排接口。 */
  interface Context {
    agentLoop: AgentLoopService
  }
}

/** 通过 LlmService 完成单次模型对话的接口实现。 */
export default class AgentLoopServiceImpl extends Service implements AgentLoopService {

  static inject = ['llm', 'systemPrompt', 'agentTools']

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
  async chat(agent: Agent, prompt: Message['content']): Promise<string> {

    if (agent.status === 'running') {
      throw new Error('当前 Agent 正在处理消息')
    }
    agent.status = 'running'

    const user: Message = { role: 'user', content: prompt }
    agent.session.append(user)

    while (true) {

      const prepared = await this.preStep(agent)

      //组装回复
      const messages: Message[] = [
        {
          role: 'system',
          content: prepared.assembly.system,
        },
        ...prepared.memory
      ]

      // 调用模型并处理响应
      const response = await this.ctx.llm.chat(agent, messages, prepared.assembly.tools)
      // 正文读取失败，或者不是合法 JSON
      const data = await response.clone().json().catch(cause => {
        throw new HarnessError(
          '模型响应读取或 JSON 解析失败',
          'LLM_RESPONSE_ERROR',
          { cause },
        )
      })
      
      // JSON 合法，但没有预期的助手消息
      const assistant = data.choices[0].message
      if (!assistant || assistant.role !== 'assistant') {
        throw new HarnessError(
          '模型响应缺少 assistant 消息',
          'LLM_RESPONSE_ERROR',
        )
      }

      agent.session.append(assistant)

      // 不用工具则返回
      if (!assistant.tool_calls?.length) {
        agent.status = 'idle'

        await this.ctx.serial('agent/turn-end', {
          agent,
          prompt,
          assistant,
        })

        return assistant.content
      }

      // 循环调用工具
      for (const tool_call of assistant.tool_calls) {
        // 执行工具
        const resule = await this.ctx.agentTools.execute(
          tool_call.function.name,
          JSON.parse(tool_call.function.arguments),
          { id: agent.sessionId }
        )

        // 记录工具
        agent.session.append({
          role: 'tool',
          tool_call_id: tool_call.id,
          content: resule.content,
        })
      }

    }
  }

  /**
  * 组装本步请求数据，并触发预处理事件。
  * @param agent 当前参与对话的 Agent。
  * @returns 本步请求数据：
  * - assembly.system：系统提示词字符串。
  * - assembly.context：动态上下文字符串数组。
  * - assembly.tools：工具定义数组。
  * - memory：经过 agent/pre-step 事件处理后的消息数组。
  **/
  private async preStep(agent: Agent): Promise<PreparedStep> {

    const prompt = this.ctx.systemPrompt.assemble()

    // 调用两个插件服务，取得本步的数据。
    const assembly = {
      system: prompt.system,
      context: prompt.context,
      tools: this.ctx.agentTools.assemble(),
    }

    agent.session.setContextSnapshot(assembly.context)
    //提示词修饰
    const payload = {
      agent,
      memory: agent.session.getHistory().slice()
    }
    const systems: Message = { role: 'system', content: assembly.system }
    agent.session.setRequestHeader(systems)
    await this.ctx.serial('agent/pre-step', payload)

    return {
      assembly,
      memory: payload.memory
    }
  }

}
