/**
 * 定义 AgentLoop 对外的对话接口，隔离调用方与具体对话实现。
 * 接收用户文本，并异步返回助手回复文字。
 * @author VelinX
 * @date 2026-10-23
 */

import type { Message } from 'llm'
import type{Agent} from "agent"
import type { ToolDefinition } from 'agent-tools'

export interface PromptAssembly{
  system: string
  context: string[]
  tools:ToolDefinition[]
}

export interface PreparedStep {
  assembly: PromptAssembly
  memory: Message[]
}

/** 对话编排服务接口，由 AgentLoopServiceImpl 实现。 */
export interface AgentLoopService {
  /**
   * 处理一次用户输入。
   * @param agent 用户代理对象。
   * @param prompt 用户输入的文本。
   * @returns 模型返回的助手回复文字。
   */
  chat(agent: Agent, prompt: Message['content']): Promise<string>
}
