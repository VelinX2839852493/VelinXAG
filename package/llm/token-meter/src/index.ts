/**
 * 注册 ctx.tokenMeter，集中估算消息中的文本、思考与工具调用长度。
 * 沿用字符数除以 4 再加每条消息 4 token 的规则，不修改输入。
 * @author VelinX
 * @date 2026-11-14
 */
import { Context, Service } from '@deepseek-ai/cordis'
import type { Message } from 'llm'
import type { TokenMeterService } from './type.ts'

export type { TokenMeterService } from './type.ts'

declare module '@deepseek-ai/cordis' {
    interface Context {
        tokenMeter: TokenMeterService
    }
}

/** 文本 token 估算服务的实现。 */
export default class TokenMeterServiceImpl extends Service implements TokenMeterService {
    /**
     * 将计量服务注册到当前上下文。
     * @param ctx Cordis 插件上下文。
     */
    constructor(ctx: Context) {
        super(ctx, 'tokenMeter')
    }

    /**
     * 累加消息中的字符，再统一换算文本 token 数。
     * @param messages 待计量的系统提示和历史消息。
     * @returns 估算 token 数；不包含图片和独立工具定义的成本。
     */
    measure(messages: readonly Message[]): number {
        let characters = 0

        for (const message of messages) {
            if (typeof message.content === 'string') {
                characters += message.content.length
            } else {
                for (const part of message.content) {
                    if (part.type === 'text') {
                        characters += part.text.length
                    }
                }
            }
            characters += message.reasoning_content?.length ?? 0
            if (message.tool_calls?.length) {
                characters += JSON.stringify(message.tool_calls).length
            }
        }

        return Math.ceil(characters / 4) + messages.length * 4
    }
}
