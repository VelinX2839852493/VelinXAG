/**
 * 导出 Agent 与沙箱升级审批参数，并声明增量、轮次失败及生命周期事件。
 * @author VelinX
 * @date 2026-11-17
 */
import type { Message, ToolDefinition } from 'llm'
import type { Agent, AgentTurnError, StreamDelta } from "./type.ts"

export type * from "./type.ts"
export type { SandboxApprovalRequest } from './approval.ts'


declare module '@deepseek-ai/cordis' {
  interface Events {

    'agent/pre-message'(payload: {
      agent: Agent
      content: Message['content']
    }): Promise<void>

    /** 收到模型增量时，推送给已注册的监听器。 */
    'agent/stream'(payload: {
      sessionId: string;
      delta: StreamDelta
    }): void

    /** 保留原来的历史处理方式；监听器可返回 reject，阻止本步调用模型。 */
    'agent/pre-step'(payload: {
      agent: Agent
      memory: Message[]
      /** 本步发送的工具定义，未由 Agent 循环组装时可省略。 */
      tools?: readonly ToolDefinition[]
    }): Promise<void | { kind: 'reject' }>

    /**
     * 请求失败后询问重试策略，不重新领取本步输入。
     * @param payload 当前 Agent、原始错误及准备进行的重试序号，从 1 开始。
     * @returns retry 允许再次请求模型；无决定时保留原始错误。
     */
    'agent/request-error'(payload: {
      agent: Agent
      error: unknown
      retry: number
    }): Promise<void | { kind: 'retry' }>

    /** 本轮失败已处理，通知宿主显示原因；不表示任务成功，后续输入仍可继续。 */
    'agent/turn-error'(payload: AgentTurnError): Promise<void>

    'agent/turn-end'(payload: {
      agent: Agent
      prompt: Message['content']
      assistant: Message
    }): Promise<void>
  }
}
