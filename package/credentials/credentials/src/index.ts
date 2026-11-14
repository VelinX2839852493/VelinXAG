/**
 * 挂载时从指定 JSON 文件加载配置，并将实现注册为 ctx.credentials。
 * 文件缺失时创建空存储，保存和删除时同步写盘；不读取环境变量。
 * @author VelinX
 * @date 2026-11-14
 */
import { Context, Service } from '@deepseek-ai/cordis'
import type { Config, ConfigValue, CredentialsService } from './type.ts'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export type { ConfigValue, CredentialsService } from './type.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    credentials: CredentialsService
  }
}

/**
 * 在文件或写入入口校验 JSON 值，防止序列化时丢失或改写数据。
 * @param value 待校验的配置值。
 * @param parents 当前递归路径中的对象，用于识别循环引用。
 * @returns 无返回值；不支持的值抛出不包含配置正文的错误。
 */
function assertConfigValue(value: unknown, parents = new Set<object>()): asserts value is ConfigValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return
  if (typeof value === 'number' && Number.isFinite(value)) return
  if (typeof value !== 'object' || value === null) {
    throw new TypeError('配置值必须是 JSON 支持的类型，数字必须是有限值')
  }
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    throw new TypeError('配置对象必须是普通对象或数组')
  }
  if (parents.has(value)) throw new TypeError('配置值不能包含循环引用')
  parents.add(value)
  for (const child of Array.isArray(value) ? value : Object.values(value)) {
    assertConfigValue(child, parents)
  }
  parents.delete(value)
}

/** 使用本地 JSON 文件保存普通配置及密钥。 */
export default class CredentialsServiceImpl extends Service implements CredentialsService {
  private readonly filename: string
  private readonly values: Map<string, ConfigValue>

  /**
   * 创建空文件或读取已有文件，在文件入口校验数据并注册服务。
   * @param ctx Cordis 插件上下文。
   * @param config 文件位置，默认 data/credentials/credentials.json。
   */
  constructor(ctx: Context, config: Config = {}) {
    super(ctx, 'credentials')
    this.filename = resolve(config.path ?? 'data/credentials/credentials.json')
    if (!existsSync(this.filename)) {
      mkdirSync(dirname(this.filename), { recursive: true })
      writeFileSync(this.filename, '{}\n', { flag: 'wx', mode: 0o600 })
    }

    const content = readFileSync(this.filename, 'utf8')
    let document: unknown
    try {
      document = JSON.parse(content)
    } catch {
      // 解析器的原始错误可能包含密钥正文，因此只报告文件位置。
      throw new Error(`配置文件不是有效 JSON：${this.filename}`)
    }
    if (!document || typeof document !== 'object' || Array.isArray(document)) {
      throw new Error(`配置文件顶层必须是对象：${this.filename}`)
    }
    assertConfigValue(document)
    const entries = Object.entries(document)
    for (const [name] of entries) {
      if (!name.trim()) {
        throw new Error(`配置名称不能为空：${this.filename}`)
      }
    }
    this.values = new Map(entries as [string, ConfigValue][])
  }

  /**
   * 从已加载的文件快照读取配置副本。
   * @param name 配置名。
   * @returns JSON 配置值；未配置时返回 undefined。
   */
  resolve(name: string): ConfigValue | undefined {
    const value = this.values.get(name)
    return value === undefined ? undefined : structuredClone(value)
  }

  /**
   * 校验并保存一个配置副本，写盘成功后再更新内存。
   * @param name 非空配置名。
   * @param value JSON 配置值，可以包含 URL、模型名、Key 等字段。
   * @returns 无返回值。
   */
  set(name: string, value: ConfigValue): void {
    if (!name.trim()) {
      throw new Error('配置名称不能为空')
    }
    assertConfigValue(value)
    const saved = structuredClone(value)
    const next = new Map(this.values)
    next.set(name, saved)
    writeFileSync(this.filename, JSON.stringify(Object.fromEntries(next), null, 2) + '\n', { mode: 0o600 })
    this.values.set(name, saved)
  }

  /**
   * 删除一个配置，写盘成功后再更新内存。
   * @param name 配置名。
   * @returns 无返回值。
   */
  unset(name: string): void {
    const next = new Map(this.values)
    next.delete(name)
    writeFileSync(this.filename, JSON.stringify(Object.fromEntries(next), null, 2) + '\n', { mode: 0o600 })
    this.values.delete(name)
  }
}
