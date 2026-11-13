/**
 * 监听模型请求失败，仅为网络和临时 HTTP 错误提供两次重试机会。
 * 等待后返回 retry 决定，实际重新发送由 AgentLoop 的 step 完成。
 * @author VelinX
 * @date 2026-11-13
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from 'agent'
import { HarnessError } from 'llm'
import { setTimeout as delay } from 'node:timers/promises'

/**
 * 注册请求重试策略，第一次等待一秒，第二次等待两秒。
 * @param ctx 提供 Agent 请求失败事件的插件上下文。
 * @returns 无；事件监听器允许重试或不作决定。
 */
function apply(ctx: Context): void {
  ctx.on('agent/request-error', async ({ error, retry }) => {
    if (!(error instanceof HarnessError)) return

    const retryable = [
      'LLM_NETWORK_ERROR',
      'LLM_TEMPORARY_HTTP_ERROR',
    ].includes(error.code)

    if (!retryable || retry > 2) return

    await delay(retry * 1000)
    return { kind: 'retry' } as const
  })
}

export default { apply }
