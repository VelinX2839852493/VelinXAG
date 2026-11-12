
import type { Message } from "llm";
import type { SessionService } from "session";


export type InboxTarget = 'next-turn' | 'next-step'

export interface Inbox {
  nextTurn: Message[]
  nextStep: Message[]
}

export interface Agent {
  session: SessionService
  sessionId: string
  think: 'low' | 'medium' | 'high'
  status: 'idle' | 'running'
  inbox: Inbox

  /** 提交下一轮输入；消息入队后立即返回。 */
  followup(message: Message): void

  /** 提交当前轮下一步输入；消息入队后立即返回。 */
  steer(message: Message): void

  /** 等待当前驱动器完全空闲，不返回某一条消息的回复。 */
  whenIdle(): Promise<void>
}

export interface agentOptions {
  think: 'low' | 'medium' | 'high'
}

/** Chat Completions 流返回的单次增量，工具参数可能分多次到达。 */
export interface StreamDelta {
  content?: string
  reasoning_content?: string
  tool_calls?: {
    index: number
    id?: string
    function?: { name?: string; arguments?: string }
  }[]
}
