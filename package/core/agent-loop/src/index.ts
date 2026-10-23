import {} from 'llm'
import { Context, Service } from '@deepseek-ai/cordis'
import type { AgentLoopService } from './type.ts'
import type{Message} from 'llm'

declare module '@deepseek-ai/cordis' {
  interface Context {
    agentLoop: AgentLoopServiceImpl
  }
}

export default class AgentLoopServiceImpl extends Service implements AgentLoopService {
  constructor(/*private*/ ctx: Context) {
    super(ctx, 'agentLoop')
  }

  async chat(): Promise<string> {
    const massage: Message[] = [
    { role: "system", content: "你是大鲸鱼" },
    { role: 'user', content: "你好" }
  ]
    const response = await this.ctx.llm.chat(massage)  
    const data = await response.json()
    console.log('AgentLoopServiceImpl chat response:', response)
    console.log('AgentLoopServiceImpl chat data', data)
    console.log('AgentLoopServiceImpl chat data.choices[0].message.content\n', data.choices[0].message.content)


    return data
  }
} 