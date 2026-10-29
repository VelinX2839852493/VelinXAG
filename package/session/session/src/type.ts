/**
 * 定义会话历史服务接口，使用 LLM 消息类型约束追加和读取操作。
 * 具体实现通过 SessionService 提供消息历史的维护能力。
 * @author VelinX
 * @date 2026-10-23
 */
import type { Message } from 'llm'


export interface SessionStoreService {

    create(id: string): SessionService

    get(id: string): SessionService | undefined

    remove(id: string): boolean

}

/** 会话消息历史的读写接口。 */
export interface SessionService {
    /**
     * 追加一条会话消息。
     * @param message 要加入历史的消息。
     * @returns 无返回值。
     */
    append(message: Message): void
    /**
     * 读取当前会话历史。
     * @returns 按追加顺序排列的消息数组。
     */
    getHistory(): Message[]

    requestHeader(): Message

    setRequestHeader(header: Message): void

    setContextSnapshot(context: string[]): void

    restore(messages: Message[]): void
}

