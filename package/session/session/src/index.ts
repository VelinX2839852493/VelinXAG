/**
 * 管理公共会话与消息快照，恢复历史时重置动态上下文缓存。
 * @author VelinX
 * @date 2026-11-04
 */
import type { SessionService, SessionStoreService } from "./type.ts"
import type { Message } from "llm"
import { Context, Service } from '@deepseek-ai/cordis'
export type { SessionService , SessionStoreService} from "./type.ts"

declare module '@deepseek-ai/cordis' {
  /** 为 Cordis 上下文补充模型服务接口。 */
  interface Context {
    sessionStore: SessionStoreServiceImpl
  }
}

export default class SessionStoreServiceImpl extends Service implements SessionStoreService{

  private sessions = new Map<string, SessionService>()

  constructor(ctx: Context) {
    super(ctx, 'sessionStore')
  }

  create(id: string): SessionService {
    if (this.sessions.has(id)) {
      throw new Error(`Session ${id} 已存在`)
    }

    const session = new SessionServiceImpl(id,this.ctx)
    this.sessions.set(id, session)
    return session
  }

  get(id: string): SessionService | undefined {
    return this.sessions.get(id)
  }

  remove(id: string): boolean {
    return this.sessions.delete(id)
  }
}



class SessionServiceImpl implements SessionService {

  private history: Message[] = []
  private header: Message = { role: 'system', content: '' }
  private contextSnapshot: string[] =[]

  private id :string
  private ctx :Context 

  constructor(id: string,ctx:Context) {
    this.id=id
    this.ctx = ctx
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

  /**
   * @param messages 待恢复的历史消息，复制后作为当前历史。
   * @returns 无；下次请求重新追加当前动态上下文。
   */
  restore(messages: Message[]): void {
    this.history = structuredClone(messages)
    this.contextSnapshot = []
  }
}

