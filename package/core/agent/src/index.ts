import type { Message } from 'llm'
import type { Agent, StreamDelta } from "./type.ts"

export type { Agent, StreamDelta } from "./type.ts"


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

    'agent/pre-step'(payload: {
      agent: Agent
      memory: Message[]
    }): Promise<void>

    'agent/turn-end'(payload: {
      agent: Agent
      prompt: Message['content']
      assistant: Message
    }): Promise<void>
  }
}
