import type { Message } from 'llm'
import type { Agent } from "./type.ts"

export type{Agent} from "./type.ts"


declare module '@deepseek-ai/cordis' {
  interface Events {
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
