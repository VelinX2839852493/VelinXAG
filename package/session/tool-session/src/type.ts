import type { Message } from 'llm'

/** 历史检索结果，line 为从 1 开始的文件行号。 */
export interface HistoryMatch {
    line: number
    message: Message
}
