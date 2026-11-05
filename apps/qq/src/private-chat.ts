/**
 * 将 QQ 私聊文字和图片串行交给公共 AgentLoop，按双方 QQ 隔离并恢复会话，再回复发送者。
 * 图片转换为模型使用的 image_url；失败记录日志后继续处理下一条来信。
 * @author VelinX
 * @date 2026-11-05
 */
import type { Context } from '@deepseek-ai/cordis'
import { parseSegments, type SnowLumaEventContext } from '@snowluma/sdk'
import type { Agent } from 'agent'
import type { Message } from 'llm'

/** 私聊回调使用的消息字段。 */
interface PrivateMessage {
    post_type: string
    self_id: number
    user_id: number
    raw_message: string
    message?: unknown
}

/** 将文字和图片按原顺序转换为模型输入。 */
function buildContent(event: PrivateMessage) {
    const parts = Array.isArray(event.message)
        ? event.message
        : parseSegments(typeof event.message === 'string' ? event.message : event.raw_message)
    const content: Message['content'] = []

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

/** 处理一条私聊：组装输入、恢复会话、调用模型、发送回复。 */
async function processMessage(app: Context, event: PrivateMessage, context: SnowLumaEventContext) {
    const content = buildContent(event)
    const hasContent = content.some(part => part.type === 'image_url' || part.text.trim())

    if (hasContent) {
        const sessionId = `qq-private-${event.self_id}-${event.user_id}`
        let session = app.sessionStore.get(sessionId)

        if (!session) {
            const history = await app.sessionPersistence.read(sessionId)
            session = app.sessionStore.create(sessionId)
            session.restore(history)
        }

        const agent: Agent = { sessionId, session, status: 'idle', think: 'low' }
        const reply = await app.agentLoop.chat(agent, content)

        if (reply.trim()) {
            await context.reply([{ type: 'text', data: { text: reply } }])
        }
    }
}

/** 创建私聊入口，让收到的消息依次执行。 */
export function createPrivateChatHandler(app: Context) {
    let pending = Promise.resolve()

    function handlePrivateMessage(event: PrivateMessage, context: SnowLumaEventContext) {
        const isIncomingMessage = event.post_type === 'message' && event.user_id !== event.self_id

        if (isIncomingMessage) {
            pending = pending
                .then(() => processMessage(app, event, context))
                .catch(error => {
                    console.error(`[QQ 私聊 ${event.user_id}] 处理失败：`, error)
                })

            return pending
        }
    }

    return handlePrivateMessage
}
