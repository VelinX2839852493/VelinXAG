/**
 * 启动本机 HTTP 网关。鉴权后将会话和设置请求转交给 ctx.api，并管理服务端生命周期。
 * @author VelinX
 * @date 2026-11-20
 */
import type { Context } from '@deepseek-ai/cordis'
// 引入 app-api 对 Cordis Context 的类型扩展，让 TypeScript 识别 ctx.api。
import type {} from 'app-api'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { RequestError, writeJson, type Route } from './http.ts'
import { createSessionRoutes } from './routes/sessions.ts'
import { createSettingsRoutes } from './routes/settings.ts'

interface Config {
    token: string
    port?: number
}

declare module '@deepseek-ai/cordis' {
    interface Context {
        // 宿主通过这个属性读取实际监听地址，端口由系统分配时也能拿到。
        apiGateway: { readonly origin: string }
    }
}

/**
 * 按路径段匹配路由模板，并按名称提取参数。
 * @param template 路由声明的路径，例如 /api/sessions/:id。
 * @param path 不含查询字符串的请求路径。
 * @returns 匹配时返回原始参数，未匹配时返回 undefined。
 */
function matchPath(template: string, path: string): Record<string, string> | undefined {
    const expected = template.split('/')
    const actual = path.split('/')
    if (expected.length !== actual.length) return

    const params: Record<string, string> = {}
    for (const [index, segment] of expected.entries()) {
        const value = actual[index]!
        // 例如把 /api/sessions/2 中的 2 存入 params.id，解码和校验交给会话路由。
        if (segment.startsWith(':') && value) params[segment.slice(1)] = value
        else if (segment !== value) return
    }
    return params
}

/**
 * 校验访问令牌并分发网关请求。
 * @param routes 本次网关注册的路由。
 * @param token 本次宿主使用的访问令牌。
 * @param request HTTP 请求。
 * @param response HTTP 响应。
 * @returns 响应已写入，或会话事件流已注册。
 */
async function dispatch(
    routes: readonly Route[],
    token: string,
    request: IncomingMessage,
    response: ServerResponse,
): Promise<void> {
    // 在路由匹配前统一校验令牌，会话 SSE 连接也经过这里。
    if (request.headers.authorization !== `Bearer ${token}`) {
        response.setHeader('WWW-Authenticate', 'Bearer')
        throw new RequestError(401, '需要网关访问令牌')
    }

    // 去掉查询字符串，再按 HTTP 方法和路径选择第一个匹配的处理函数。
    const path = request.url?.split('?', 1)[0] ?? ''
    for (const route of routes) {
        if (request.method !== route.method) continue
        const params = matchPath(route.path, path)
        if (params) return route.handle({ request, response, params })
    }
    throw new RequestError(404, '接口不存在')
}

/**
 * 挂载本机网关。插件卸载时关闭 HTTP 连接，释放会话订阅。
 * @param ctx 提供应用 API 与日志的 Cordis 上下文。
 * @param config 访问令牌和端口，端口 0 表示由系统分配。
 * @returns 先提供清理函数，再启动监听并发布网关地址。
 */
async function* apply(ctx: Context, { token, port = 3100 }: Config) {
    if (!token || /\s/.test(token)) throw new Error('网关令牌必须是无空白字符的非空字符串')
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('网关端口必须在 0 到 65535 之间')

    const api = ctx.api
    const logger = ctx.logger('api-gateway')
    // 用同一个停止信号通知所有会话事件流撤销订阅。
    const lifetime = new AbortController()
    // 启动时汇总会话和设置模块声明的路由，处理请求时复用这份列表。
    const routes = [
        ...createSessionRoutes(api.sessions, lifetime.signal),
        ...createSettingsRoutes(api.settings),
    ]
    const server = createServer((request, response) => {
        void dispatch(routes, token, request, response).catch(error => {
            if (response.destroyed) return
            // 请求校验等已知错误携带 HTTP 状态码，可以直接回给客户端。
            if (error instanceof RequestError) {
                writeJson(response, error.status, { error: error.message })
                return
            }
            logger.error(error)
            // 状态码已随响应头发出时，直接结束当前响应。
            if (response.headersSent) response.end()
            else writeJson(response, 500, { error: '网关处理请求失败' })
        })
    })

    // 等待
    // Cordis 先登记这个清理函数，再继续执行下面的监听代码。
    yield async () => {
        lifetime.abort()
        if (!server.listening) return
        const closed = once(server, 'close')
        // 先停止接收新连接，再关闭已有连接，包括仍在等待更新的 SSE。
        server.close()
        server.closeAllConnections()
        await closed
    }

    // 绑定本机回环地址。监听就绪后再公布实际端口。
    server.listen(port, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address() as AddressInfo
    // 网关插件登记地址
    // web-host 主动读出来，再打印到终端
    ctx.provide('apiGateway', { origin: `http://127.0.0.1:${address.port}` })
}

// Cordis 等 ctx.api 可用后再启动网关。
export default { name: 'api-gateway', inject: ['api'], apply }
