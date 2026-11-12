/**
 * 导出 Agent 与沙箱升级审批参数，并声明 Agent 生命周期事件。
 * @author VelinX
 * @date 2026-11-06
 */
import type { Message } from 'llm'
import type { Agent, StreamDelta } from "./type.ts"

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
    }): Promise<void | { kind: 'reject' }>

    'agent/turn-end'(payload: {
      agent: Agent
      prompt: Message['content']
      assistant: Message
    }): Promise<void>
  }
}
