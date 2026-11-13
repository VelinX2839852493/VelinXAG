/**
 * 定义 Agent 消息队列、运行时取消及流式输出接口。
 * @author VelinX
 * @date 2026-11-13
 */
import type { Message } from "llm";
import type { SessionService } from "session";


export type InboxTarget = 'next-turn' | 'next-step'

export interface Inbox {
  nextTurn: Message[]
  nextStep: Message[]
}

/** 本轮停止的来源；释放应用时使用 disposed。 */
export interface AgentCancelCause {
  kind: 'user' | 'disposed'
}

/** 取消默认清空输入，显式保留时等待下一次输入唤醒。 */
export interface CancelOptions {
  keepInbox?: boolean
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

  /**
   * 请求取消当前轮，不提前结束正在执行的工具。
   * @param cause 取消来源，默认用户取消。
   * @param options 是否保留尚未消费的输入，默认清空。
   * @returns 无；通过 whenIdle 等待取消收尾。
   */
  cancel(cause?: AgentCancelCause, options?: CancelOptions): void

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
