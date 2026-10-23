import { } from 'llm'
import { Context, Service } from '@deepseek-ai/cordis'
import type { AgentLoopService } from './type.ts'
import type { Message } from 'llm'

declare module '@deepseek-ai/cordis' {
  interface Context {
    agentLoop: AgentLoopServiceImpl
  }
}

export default class AgentLoopServiceImpl extends Service implements AgentLoopService {
  constructor(/*private*/ ctx: Context) {
    super(ctx, 'agentLoop')
  }

  async chat(prompt: string): Promise<string> {

    const system: Message= { role: "system", content: "你是大鲸鱼" }
    const user: Message = { role: 'user', content: prompt }
    const messages: Message[] = [system, user]
    const response = await this.ctx.llm.chat(messages)
    const data = await response.json()
    // console.log('AgentLoopServiceImpl chat response:', response)
    // console.log('AgentLoopServiceImpl chat data', data)
    // console.log('AgentLoopServiceImpl chat data.choices[0].message.content\n', data.choices[0].message.content)


    return  data.choices[0].message.content
  }
} 