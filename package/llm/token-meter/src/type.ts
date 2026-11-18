/**
 * 定义独立的请求输入 token 估算接口，供压缩等模块复用。
 * @author VelinX
 * @date 2026-11-14
 */
import type { Message, ToolDefinition } from 'llm'

/** 只负责计量，不决定何时压缩或修改会话。 */
export interface TokenMeterService {
    /**
     * 估算消息正文、思考、图片、工具调用与工具定义占用的输入 token。
     * @param messages 包含系统提示和历史的待计量消息。
     * @param tools 随请求发送的工具定义，可以省略。
     * @returns 请求的估算输入 token 数。
     */
    measure(messages: readonly Message[], tools?: readonly ToolDefinition[]): number
}
