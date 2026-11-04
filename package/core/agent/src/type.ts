
import type { SessionService } from "session";


export interface Agent{
    session: SessionService
    status:'idle'|'running'
    think: 'low' | 'medium' | 'high',
    sessionId: string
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
