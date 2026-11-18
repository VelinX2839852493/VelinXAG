/**
 * 向指定模型发送单条问候，读取非流式回复并记录请求耗时。
 * @author VelinX
 * @date 2026-11-18
 */
import { HarnessError } from './error.ts'
import type { LlmConnection } from './type.ts'

/** 模型连接测试的完整响应耗时。 */
export interface LlmConnectionTestResult {
  elapsedMs: number
}

/**
 * 发送一句「你好」并等待完整回复。
 * @param connection 已校验的模型地址、模型 ID 和 API Key。
 * @returns 完整请求的毫秒数；请求失败或回复无效时抛出错误。
 */
export async function testLlmConnection(connection: LlmConnection): Promise<LlmConnectionTestResult> {
  const { apiUrl, model, apiKey } = connection
  const body = JSON.stringify({
    model,
    messages: [{ role: 'user', content: '你好' }],
    tools: [],
    stream: false,
    reasoning_effort: 'low',
  })
  const startedAt = performance.now()
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body,
  }).catch(cause => {
    throw new HarnessError('模型网络请求失败', 'LLM_NETWORK_ERROR', { cause })
  })

  if (!response.ok) {
    await response.body?.cancel()
    const code = [429, 502, 503, 504].includes(response.status) ? 'LLM_TEMPORARY_HTTP_ERROR' : 'LLM_HTTP_ERROR'
    throw new HarnessError(`模型连接测试失败：HTTP ${response.status}`, code)
  }

  const data = await response.json().catch(cause => {
    throw new HarnessError('模型连接测试未收到有效回复', 'LLM_RESPONSE_ERROR', { cause })
  })
  const elapsedMs = Math.round(performance.now() - startedAt)
  const reply: unknown = data?.choices?.[0]?.message?.content
  if (typeof reply !== 'string' || !reply.trim()) {
    throw new HarnessError('模型连接测试未收到有效回复', 'LLM_RESPONSE_ERROR')
  }
  return { elapsedMs }
}
