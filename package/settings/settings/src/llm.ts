/**
 * 提供模型配置专用写入入口，合并已有配置并校验连接字段。
 * 通过通用设置服务读写 llm 配置组，保持原有 JSON 存储结构。
 * @author VelinX
 * @date 2026-11-18
 */
import { parseLlmConnection } from 'llm'
import type { SettingsService } from './type.ts'

/** 保存模型配置时提交的连接字段。 */
export interface LlmProfileInput {
  apiUrl: string
  model: string

  /** 省略或留空时沿用已有密钥，新建配置时必填。 */
  apiKey?: string
}

/**
 * 保存一份模型配置。首次保存时选中该配置，编辑时保留其他字段和当前选中项。
 * @param settings 通用设置服务，提供配置组读取和写入。
 * @param name 要新建或更新的配置名称。
 * @param input API 地址、模型 ID 及可选的新密钥。
 * @returns 无返回值；校验或持久化失败时抛出错误。
 */
export function saveLlmProfile(settings: SettingsService, name: string, input: LlmProfileInput): void {
  if (!name.trim()) throw new Error('模型配置名称不能为空')

  const group = settings.get('llm')
  const profiles = group?.profiles ?? {}
  const stored = Object.hasOwn(profiles, name) ? profiles[name] : undefined
  const previous = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
  const connection = parseLlmConnection({
    apiUrl: input.apiUrl,
    model: input.model,
    apiKey: input.apiKey?.trim() ? input.apiKey : previous.apiKey,
  })

  settings.set('llm', {
    active: group?.active ?? name,
    profiles: { ...profiles, [name]: { ...previous, ...connection } },
  })
}
