/**
 * 将任意来源的连接配置校验为 LLM 调用参数，避免各调用方重复校验。
 * 本函数不读取配置文件、环境变量或 settings 服务。
 * @author VelinX
 * @date 2026-11-15
 */
import type { LlmConnection } from './type.ts'
import { HarnessError } from './error.ts'

/**
 * 在调用方的数据入口校验 URL、模型名和 Key，并返回独立的连接对象。
 * @param value 调用方从文件、界面或其他来源取得的配置。
 * @returns 已校验的连接参数；无效时抛出不包含配置值的错误。
 */
export function parseLlmConnection(value: unknown): LlmConnection {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HarnessError('请提供有效的 LLM 连接配置', 'LLM_CONFIG_ERROR')
  }
  if (!('apiUrl' in value) || typeof value.apiUrl !== 'string' || !value.apiUrl.trim()
    || !('model' in value) || typeof value.model !== 'string' || !value.model.trim()
    || !('apiKey' in value) || typeof value.apiKey !== 'string' || !value.apiKey.trim()) {
    throw new HarnessError('LLM 连接配置的 apiUrl、model、apiKey 必须是非空字符串', 'LLM_CONFIG_ERROR')
  }
  return { apiUrl: value.apiUrl, model: value.model, apiKey: value.apiKey }
}
