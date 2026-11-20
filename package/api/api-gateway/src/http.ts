/**
 * 统一网关的 HTTP 错误、JSON 请求解析和响应写法。
 * @author VelinX
 * @date 2026-11-20
 */
import type { IncomingMessage, ServerResponse } from 'node:http'

const MAX_BODY_BYTES = 64 * 1024

/** 交给路由处理函数的 HTTP 请求及路径参数。 */
export interface RouteRequest {
    request: IncomingMessage
    response: ServerResponse
    params: Readonly<Record<string, string>>
}

/** 路由声明。以 : 开头的路径段定义命名参数。 */
export interface Route {
    method: string
    path: string
    handle(context: RouteRequest): void | Promise<void>
}

/** 客户端能够处理的 HTTP 失败。 */
export class RequestError extends Error {
    /**
     * 创建请求错误。
     * @param status HTTP 状态码。
     * @param message 返回给客户端的错误说明。
     */
    constructor(readonly status: number, message: string) {
        super(message)
    }
}

/**
 * 读取大小受限的 JSON 对象。
 * @param request 客户端请求。
 * @returns 尚未进行业务字段校验的请求体。
 */
export async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) {
        throw new RequestError(415, '请使用 application/json')
    }
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
        size += chunk.length
        if (size > MAX_BODY_BYTES) {
            request.resume()
            throw new RequestError(413, '请求正文超过 64 KiB')
        }
        chunks.push(chunk)
    }
    let body: unknown
    try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
        throw new RequestError(400, '请求正文必须是有效 JSON')
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new RequestError(400, '请求正文必须是 JSON 对象')
    }
    return body as Record<string, unknown>
}

/**
 * 写入禁止缓存的 JSON 响应。
 * @param response 当前请求的响应。
 * @param status HTTP 状态码。
 * @param value 要序列化的结果。
 * @returns 无返回值。
 */
export function writeJson(response: ServerResponse, status: number, value: unknown): void {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    response.end(JSON.stringify(value))
}
