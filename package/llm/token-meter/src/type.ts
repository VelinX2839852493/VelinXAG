/**
 * 定义独立的文本 token 估算接口，供压缩等模块复用。
 * @author VelinX
 * @date 2026-11-14
 */
import type { Message } from 'llm'

/** 只负责计量，不决定何时压缩或修改会话。 */
export interface TokenMeterService {
    /**
     * 估算消息正文、思考和工具调用占用的文本 token 数。
     * @param messages 包含系统提示和历史的待计量消息。
     * @returns 累计 UTF-8 字节数除以 4 向上取整，再加每条消息 4 token。
     */
    measure(messages: readonly Message[]): number
}
