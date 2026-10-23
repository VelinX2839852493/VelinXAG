import { } from 'llm'
import { Context,Service } from '@deepseek-ai/cordis'
import type { AgentLoopService } from './type.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    agentLoop: AgentLoopServiceImpl
  }
}

export default class AgentLoopServiceImpl extends Service implements AgentLoopService {
    constructor(/*private*/ ctx: Context) {
        super(ctx, 'agentLoop')
    }

    chat(name: string): string {
        return this.ctx.llm.chat(name)
    }
} 