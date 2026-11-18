/**
 * 将 QQ 私聊文字和图片串行交给应用 API，按双方 QQ 隔离会话，再回复发送者。
 * 监听会话的最终回复，失败时记录日志并继续处理下一条来信。
 * @author VelinX
 * @date 2026-11-05
 */
import { parseSegments, type SnowLumaEventContext } from '@snowluma/sdk'
import type { AppApi, ChatContent } from 'api'

/** 私聊回调使用的消息字段。 */
interface PrivateMessage {
    post_type: string
    self_id: number
    user_id: number
    raw_message: string
    message?: unknown
}

/**
 * 将文字和图片按原顺序转换为模型输入。
 * @param event QQ 私聊消息。
 * @returns 可供聊天会话接收的内容块。
 */
function buildContent(event: PrivateMessage) {
    const parts = Array.isArray(event.message)
        ? event.message
        : parseSegments(typeof event.message === 'string' ? event.message : event.raw_message)
    const content: Exclude<ChatContent, string> = []

    for (const part of parts) {
        if (part.type === 'text') {
            content.push({ type: 'text', text: part.data.text })
        } else if (part.type === 'image') {
            const url = part.data.url || part.data.file
            content.push({ type: 'image_url', image_url: { url } })
        }
    }

    return content
}

/**
 * 打开对应的会话，提交消息并转发本轮最终回复。
 * @param api 应用公开接口。
 * @param event 待处理的私聊消息。
 * @param context 用于向发送者回复的 QQ 事件上下文。
 * @returns 本条消息处理结束时完成。
 */
async function processMessage(api: AppApi, event: PrivateMessage, context: SnowLumaEventContext) {
    const content = buildContent(event)
    const hasContent = content.some(part => part.type === 'image_url' || part.text.trim())

    if (hasContent) {
        const sessionId = `qq-private-${event.self_id}-${event.user_id}`
        const session = await api.sessions.open(sessionId, { think: 'low' })
        let reply = ''
        const unsubscribe = session.onTurnEnd(text => { reply = text })
        try {
            session.send(content)
            await session.whenIdle()
        } finally {
            unsubscribe()
        }

        if (reply.trim()) {
            await context.reply([{ type: 'text', data: { text: reply } }])
        }
    }
}

/**
 * 创建私聊入口，让收到的消息依次执行。
 * @param api 应用公开接口。
 * @returns 可注册给 SnowLuma 的私聊监听器。
 */
export function createPrivateChatHandler(api: AppApi) {
    let pending = Promise.resolve()

    function handlePrivateMessage(event: PrivateMessage, context: SnowLumaEventContext) {
        const isIncomingMessage = event.post_type === 'message' && event.user_id !== event.self_id

        if (isIncomingMessage) {
            pending = pending
                .then(() => processMessage(api, event, context))
                .catch(error => {
                    console.error(`[QQ 私聊 ${event.user_id}] 处理失败：`, error)
                })

            return pending
        }
    }

    return handlePrivateMessage
}
