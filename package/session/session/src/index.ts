import type{ SessionService } from "./type.ts"
import type{ Message } from "llm"
import { Context, Service } from '@deepseek-ai/cordis'
export type{ SessionService } from "./type.ts"

declare module '@deepseek-ai/cordis' {
  /** 为 Cordis 上下文补充模型服务接口。 */
  interface Context {
    session: SessionServiceImpl
  }
}

export default class SessionServiceImpl extends Service implements SessionService {

  private history: Message[] = []
  private header: Message = { role: 'system', content: '' }
  private contextSnapshot: Message|undefined

  constructor(ctx: Context) {
    super(ctx, 'session')
  }

  append(message: Message): void {
    this.history.push(message)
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
  setContextSnapshot(context: Message): void {
    const previous = this.contextSnapshot

    if (
      previous &&
      this.history.includes(previous) &&
      previous.role === context.role &&
      previous.content === context.content
    ) {
      return
    }

    this.append(context)
    this.contextSnapshot = context
  }
}

