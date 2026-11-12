/**
 * 定义 AgentLoop 服务与单步请求的数据结构，隔离调用方和具体循环实现。
 * 服务负责创建 Agent；Agent 再通过消息队列驱动模型请求和工具调用。
 * @author VelinX
 * @date 2026-11-12
 */

import type { Message } from 'llm'
import type{Agent,agentOptions} from "agent"
import type { ToolDefinition } from 'agent-tools'
import type { SessionService } from 'session'

/** 系统提示与工具服务在每次模型请求前组装的数据。 */
export interface PromptAssembly{
  /** 放在请求首部的系统提示词。 */
  system: string
  /** 动态上下文片段，由会话服务比较快照并将变化追加到历史。 */
  context: string[]
  /** 供模型选择的工具定义，不包含本地执行函数。 */
  tools:ToolDefinition[]
}

/** preStep 的返回值：静态请求配置与本步实际使用的历史。 */
export interface PreparedStep {
  /** enter 允许请求模型；reject 拒绝本步，由 turn 结束当前轮。 */
  kind: 'enter' | 'reject'
  /** 本步从队列领取的原始输入；turn 用首步的输入保留 turn-end 的 prompt。 */
  inputs: Message[]
  assembly: PromptAssembly
  /** agent/pre-step 监听器处理后的消息；不包含单独放在首部的系统提示。 */
  memory: Message[]
}

/** 对话编排服务接口，由 AgentLoopServiceImpl 实现。 */
export interface AgentLoopService {
  /**
   * 创建绑定指定会话的 Agent。
   * @param session 会话服务。
   * @param sessionId 会话标识。
   * @param agentOptions Agent 配置，当前使用 think 指定模型思考强度。
   * @returns 实现 Agent 接口的具体实例。
   */
  create(session: SessionService, sessionId: string,agentOptions:agentOptions): Agent
}
