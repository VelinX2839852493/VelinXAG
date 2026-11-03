import type { Message } from 'llm'

export interface SessionPersistenceService {
  /** 将一条消息追加到指定会话的 session.jsonl 和 history.jsonl。 */
  save(sessionId: string, message: Message): Promise<void>

  /** 用指定消息整体覆盖 session.jsonl，保留 history.jsonl。 */
  overwrite(sessionId: string, messages: Message[]): Promise<void>

  /** 读取指定会话的全部历史；会话不存在时返回空数组。 */
  read(sessionId: string): Promise<Message[]>
}
