import type { SessionService } from "./type.ts"
import type { Message } from "llm"
import { Context, Service } from '@deepseek-ai/cordis'
export type { SessionService } from "./type.ts"

declare module '@deepseek-ai/cordis' {
  /** 为 Cordis 上下文补充模型服务接口。 */
  interface Context {
    session: SessionServiceImpl
  }
}

export default class SessionServiceImpl extends Service implements SessionService {

  private history: Message[] = []
  private header: Message = { role: 'system', content: '' }
  private contextSnapshot: string[] =[]

  private id = "1"

  constructor(ctx: Context) {
    super(ctx, 'session')
  }

  append(message: Message): void {

    // 保存快照，避免调用方后续修改对象影响待写内容。
    const snapshot = structuredClone(message)
    const seq = this.history.length

    this.history.push(snapshot)
    this.ctx.emit('session/append', {
      sessionId: this.id,
      seq,
      message: snapshot,
    })

  }

  getHistory(): Message[] {
    return this.history
  }

  requestHeader(): Message {
    return this.header
  }

  setRequestHeader(header: Message): void {
    this.header = header
  }

  setContextSnapshot(context: string[]): void {

    // const changed: string[] = []
    // for (let i = 0; i < context.length; i++) {
    //   const text = context[i]!

    //   if (text !== this.contextSnapshot[i]) {
    //     changed.push(text)
    //   }
    // }
    
    const changed = context.filter(
      (text, i) => text !== this.contextSnapshot[i]
    )

    this.contextSnapshot = [...context]
    if (changed.length === 0) return undefined
    this.append({
      role: 'system',
      content: changed.join('\n'),
    })
  }

  restore(messages: Message[]): void {
    this.history = structuredClone(messages)
  }
}

