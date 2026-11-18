/**
 * 注册 ctx.tokenMeter，集中估算请求消息、图片和工具定义的输入 token。
 * 文本按 UTF-8 字节计量，图片块按张预估，不读取附件内容。
 * @author VelinX
 * @date 2026-11-17
 */
import { Context, Service } from '@deepseek-ai/cordis'
import { Buffer } from 'node:buffer'
import type { Message, ToolDefinition } from 'llm'
import type { TokenMeterService } from './type.ts'

export type { TokenMeterService } from './type.ts'

declare module '@deepseek-ai/cordis' {
    interface Context {
        tokenMeter: TokenMeterService
    }
}

/** 请求输入 token 估算服务的实现。 */
export default class TokenMeterServiceImpl extends Service implements TokenMeterService {
    /**
     * 将计量服务注册到当前上下文。
     * @param ctx Cordis 插件上下文。
     */
    constructor(ctx: Context) {
        super(ctx, 'tokenMeter')
    }

    /**
     * 累加文本和工具定义的 UTF-8 字节，统一取整后加上消息及图片开销。
     * @param messages 待计量的系统提示和历史消息。
     * @param tools 随请求发送的工具定义，省略时按无工具处理。
     * @returns 本次请求的估算输入 token 数。
     */
    measure(messages: readonly Message[], tools: readonly ToolDefinition[] = []): number {
        let bytes = tools.length > 0 ? Buffer.byteLength(JSON.stringify(tools), 'utf8') : 0
        let imageCount = 0

        for (const message of messages) {
            if (typeof message.content === 'string') {
                bytes += Buffer.byteLength(message.content, 'utf8')
            } else {
                for (const part of message.content) {
                    if (part.type === 'text') {
                        bytes += Buffer.byteLength(part.text, 'utf8')
                    } else if (part.type === 'image_url') {
                        imageCount++
                    }
                }
            }
            bytes += Buffer.byteLength(message.reasoning_content ?? '', 'utf8')
            bytes += Buffer.byteLength(message.tool_call_id ?? '', 'utf8')
            if (message.tool_calls?.length) {
                bytes += Buffer.byteLength(JSON.stringify(message.tool_calls), 'utf8')
            }
        }

        // 每个图片块按 2,048 token 估算，本地引用和 data URL 使用同一权重。
        return Math.ceil(bytes / 4) + messages.length * 4 + imageCount * 2048
    }
}
