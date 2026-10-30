import type { Message } from 'llm'

export interface SessionPersistenceService {
  /** 将一条消息追加保存到指定会话。 */
  save(sessionId: string, message: Message): Promise<void>

  /** 用指定消息整体覆盖会话文件。 */
  overwrite(sessionId: string, messages: Message[]): Promise<void>

  /** 读取指定会话的全部历史；会话不存在时返回空数组。 */
  read(sessionId: string): Promise<Message[]>
}
