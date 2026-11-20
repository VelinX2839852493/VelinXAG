/**
 * 启动现有应用后端和独立 API 网关，收到退出信号时释放 Cordis 服务。
 * @author VelinX
 * @date 2026-11-20
 */
import { randomBytes } from 'node:crypto'
import boot from 'app-boot'
import gateway from 'api-gateway'

// 有固定令牌就沿用，否则为本次启动生成一个临时令牌。
const configuredToken = process.env.VELINX_GATEWAY_TOKEN
const token = configuredToken || randomBytes(32).toString('hex')
// 默认使用 3100，显式配置 0 时由系统分配空闲端口。
const port = Number(process.env.VELINX_GATEWAY_PORT || 3100)
// 先启动后端 Cordis，网关依赖它提供的 ctx.api。
const ctx = await boot('web')
// promise 用来等待退出，resolve() 用来结束这次等待。
const stopped = Promise.withResolvers<void>()

/** 收到退出信号后结束等待，让宿主进入清理流程。 */
function onStop(): void {
    stopped.resolve()
}

// Ctrl+C 会触发 SIGINT，SIGTERM 是进程收到的终止请求。
process.once('SIGINT', onStop)
process.once('SIGTERM', onStop)
try {
    // 挂载网关插件，等待 HTTP 服务开始监听。
    await ctx.plugin(gateway, { token, port })
    // 打印实际监听地址，以及本次生成的临时令牌。
    console.log(`API 网关已启动 ${ctx.apiGateway.origin}`)
    if (!configuredToken) console.log(`本次网关令牌 ${token}`)
    // 暂停这里的后续执行，HTTP 服务继续接收请求，直到 onStop 调用 resolve()。
    await stopped.promise
} finally {
    // 清除进程信号监听，再由 Cordis 关闭网关、SSE 连接和其他插件。
    process.off('SIGINT', onStop)
    process.off('SIGTERM', onStop)
    // 后端服务和网关插件都是通过这个 ctx 加载的，所以释放根 fiber 时，Cordis 会卸载它管理的插件，并执行各插件登记的清理函数。
    await ctx.fiber.dispose()
}
