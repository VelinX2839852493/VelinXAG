/**
 * 校验会话请求并适配应用 API，通过 SSE 转发回复与轮次结果。
 * @author VelinX
 * @date 2026-11-20
 */
import type { AppApi, ChatSession } from 'app-api'
import type { ServerResponse } from 'node:http'
import { readJson, RequestError, writeJson, type Route, type RouteRequest } from '../http.ts'

const MAX_PENDING_EVENT_BYTES = 1024 * 1024

/**
 * 解析会话 ID，校验它能作为会话存储的目录名。
 * @param segment URL 中的原始路径段。
 * @returns 解码后的会话 ID。
 */
function parseSessionId(segment: string): string {
    let id: string
    try {
        id = decodeURIComponent(segment)
    } catch {
        throw new RequestError(400, '会话 ID 的路径编码无效')
    }
    const directory = encodeURIComponent(id)
    if (!id.trim() || directory.length > 255 || directory.endsWith('.')
        || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(directory)) {
        throw new RequestError(400, '会话 ID 无效')
    }
    return id
}

/**
 * 订阅已有会话事件，在连接关闭时退订。
 * @param session 应用 API 提供的会话。
 * @param response SSE 响应。
 * @param closing 网关卸载时触发的信号。
 * @returns 无返回值，连接保持打开以接收后续事件。
 */
function followSession(session: ChatSession, response: ServerResponse, closing: AbortSignal): void {
    if (response.destroyed || closing.aborted) return
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' })

    /**
     * 向客户端写入事件，关闭积压过多的连接。
     * @param event SSE 事件名。
     * @param data 可序列化的数据。
     * @returns 无返回值。
     */
    function send(event: string, data: unknown): void {
        if (response.destroyed) return
        if (response.writableLength > MAX_PENDING_EVENT_BYTES) response.destroy()
        else response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    }

    const unsubscribe = [
        session.onStream(delta => send('delta', delta)),
        session.onTurnEnd(reply => send('turn-end', { reply })),
        session.onTurnError(message => send('turn-error', { message })),
    ]
    /** 连接关闭或网关卸载时撤销订阅，无返回值。 */
    function dispose(): void {
        response.off('close', dispose)
        closing.removeEventListener('abort', dispose)
        unsubscribe.forEach(cancel => cancel())
    }
    response.once('close', dispose)
    closing.addEventListener('abort', dispose, { once: true })
    send('ready', { id: session.id, status: session.status })
}

/**
 * 注册会话状态、消息、取消和事件流路由。
 * @param sessions 应用的会话 API。
 * @param closing 网关卸载时触发的信号。
 * @returns 会话路由列表。
 */
export function createSessionRoutes(sessions: AppApi['sessions'], closing: AbortSignal): Route[] {
    /**
     * 返回会话状态和历史。
     * @param context 包含会话 ID 的查询请求上下文。
     * @returns 响应写入后兑现的 Promise。
     */
    async function getSession({ params, response }: RouteRequest): Promise<void> {
        const session = await sessions.open(parseSessionId(params.id!))
        writeJson(response, 200, { id: session.id, status: session.status, history: session.history() })
    }

    /**
     * 建立会话的 SSE 订阅。
     * @param context 包含会话 ID 的事件流请求上下文。
     * @returns 注册事件订阅后兑现的 Promise。
     */
    async function getEvents({ params, response }: RouteRequest): Promise<void> {
        const session = await sessions.open(parseSessionId(params.id!))
        followSession(session, response, closing)
    }

    /**
     * 校验消息并提交到会话队列。
     * @param context 包含会话 ID 和消息正文的请求上下文。
     * @returns 请求入队并写入响应后兑现的 Promise。
     */
    async function sendMessage({ params, request, response }: RouteRequest): Promise<void> {
        const id = parseSessionId(params.id!)
        const { content } = await readJson(request)
        if (typeof content !== 'string' || !content.trim()) {
            throw new RequestError(400, 'content 必须是非空文本')
        }
        const session = await sessions.open(id)
        session.send(content)
        writeJson(response, 202, { accepted: true })
    }

    /**
     * 提交取消当前轮的请求。
     * @param context 包含会话 ID 的取消请求上下文。
     * @returns 提交取消并写入响应后兑现的 Promise。
     */
    async function cancelTurn({ params, response }: RouteRequest): Promise<void> {
        const session = await sessions.open(parseSessionId(params.id!))
        session.cancel()
        writeJson(response, 202, { accepted: true })
    }

    return [
        { method: 'GET', path: '/api/sessions/:id', handle: getSession },
        { method: 'GET', path: '/api/sessions/:id/events', handle: getEvents },
        { method: 'POST', path: '/api/sessions/:id/messages', handle: sendMessage },
        { method: 'POST', path: '/api/sessions/:id/cancel', handle: cancelTurn },
    ]
}
