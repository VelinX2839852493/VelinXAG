/**
 * 挂载时从指定 JSON 文件加载配置，统一通过 ctx.settings 读写。
 * 初始化可选的思考强度，为缺少该组的已有文件补齐默认配置。
 * 所有配置组统一为 active/profiles，选项正文支持任意 JSON，变更同步写盘。
 * 从同一包入口导出模型和工作区配置的业务方法与类型。
 * @author VelinX
 * @date 2026-11-15
 */
import { Context, Service } from '@deepseek-ai/cordis'
import type { Config, ConfigGroup, ConfigValue, OptionInfo, SettingsService } from './type.ts'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export type { ConfigGroup, ConfigValue, OptionInfo, SettingsService } from './type.ts'
export { saveLlmProfile, type LlmProfileInput } from './llm.ts'
export {
  listWorkspaceProfiles,
  saveWorkspaceProfile,
  selectWorkspaceProfile,
  resolveWorkspaceRoot,
  type WorkspaceProfile,
  type WorkspaceProfileInput,
} from './workspace.ts'

const DEFAULT_THINK = {
  active: 'low',
  profiles: { low: 'low', medium: 'medium', high: 'high' },
} as const

/**
 * 读取 Agent 使用的思考强度。
 * @param settings 通用设置服务。
 * @returns 当前档位，缺少配置组时返回默认档位。
 */
export function getThink(settings: SettingsService): keyof typeof DEFAULT_THINK.profiles {
  const think = settings.getSelectedOption('think')
  if (think === undefined) return DEFAULT_THINK.active
  if (think === 'low' || think === 'medium' || think === 'high') return think
  throw new Error('思考强度必须是 low、medium 或 high')
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    settings: SettingsService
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

/**
 * 在文件加载和整组保存入口统一校验配置结构及选项正文。
 * @param value 待校验的配置组。
 * @returns 无返回值；结构无效时抛出不包含配置正文的错误。
 */
function assertConfigGroup(value: unknown): asserts value is ConfigGroup {
  assertConfigValue(value)
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('配置组必须是包含 active 和 profiles 的对象')
  }
  const profiles = value.profiles
  if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles) || !Object.keys(profiles).length) {
    throw new TypeError('配置组的 profiles 必须是非空对象')
  }
  if (Object.keys(profiles).some(name => !name.trim())) {
    throw new TypeError('配置组选项名称不能为空')
  }
  if (typeof value.active !== 'string' || !value.active.trim() || !Object.hasOwn(profiles, value.active)) {
    throw new TypeError('配置组的 active 必须指向 profiles 中已保存的选项')
  }
}

/** 使用本地 JSON 文件保存统一配置组及当前选择。 */
export default class SettingsServiceImpl extends Service implements SettingsService {
  private readonly filename: string
  private readonly values: Map<string, ConfigGroup>

  /**
   * 创建或读取配置文件，校验已保存的配置组并初始化思考强度。
   * @param ctx Cordis 插件上下文。
   * @param config 文件位置，默认 data/settings/settings.json。
   */
  constructor(ctx: Context, config: Config = {}) {
    super(ctx, 'settings')
    this.filename = resolve(config.path ?? 'data/settings/settings.json')
    if (!existsSync(this.filename)) {
      mkdirSync(dirname(this.filename), { recursive: true })
      writeFileSync(this.filename, JSON.stringify({ think: DEFAULT_THINK }, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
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
    const values = new Map<string, ConfigGroup>()
    for (const [name, group] of Object.entries(document)) {
      if (!name.trim()) {
        throw new Error(`配置组名称不能为空：${this.filename}`)
      }
      assertConfigGroup(group)
      values.set(name, group)
    }
    this.values = values
    if (!values.has('think')) this.set('think', DEFAULT_THINK)
  }

  /**
   * 从已加载的文件快照读取整个配置组的副本。
   * @param name 配置组名称。
   * @returns 配置组；未配置时返回 undefined。
   */
  get(name: string): ConfigGroup | undefined {
    const value = this.values.get(name)
    return value === undefined ? undefined : structuredClone(value)
  }

  /**
   * 读取通用配置组当前选中的配置内容副本。
   * @param groupName 配置组名称，例如 llm。
   * @returns 当前选项的 JSON 正文；配置组不存在时返回 undefined。
   */
  getSelectedOption(groupName: string): ConfigValue | undefined {
    const group = this.get(groupName)
    return group ? group.profiles[group.active] : undefined
  }

  /**
   * 列出配置组中的选项名称和选中状态，不返回配置正文。
   * @param groupName 配置组名称，例如 llm。
   * @returns 每项包含 name 和 selected；配置组不存在时抛出错误。
   */
  listOptions(groupName: string): OptionInfo[] {
    const group = this.get(groupName)
    if (!group) throw new Error(`配置组不存在：${groupName}`)
    return Object.keys(group.profiles).map(optionName => ({ name: optionName, selected: group.active === optionName }))
  }

  /**
   * 选中已保存的配置，保留组内其他选项并持久化。
   * @param groupName 配置组名称，例如 llm。
   * @param optionName 已保存的选项名称，例如 thirdparty。
   * @returns 无返回值；配置组或选项不存在时抛出错误，不验证业务字段。
   */
  selectOption(groupName: string, optionName: string): void {
    const group = this.get(groupName)
    if (!group) throw new Error(`配置组不存在：${groupName}`)
    if (!optionName.trim() || !Object.hasOwn(group.profiles, optionName)) {
      throw new Error(`配置组选项不存在：${groupName}/${optionName}`)
    }
    this.set(groupName, { ...group, active: optionName })
  }

  /**
   * 校验并整体替换配置组，写盘成功后再更新内存。
   * @param name 非空配置组名称。
   * @param group 包含有效 active 和非空 profiles 的完整配置组。
   * @returns 无返回值。
   */
  set(name: string, group: ConfigGroup): void {
    if (!name.trim()) {
      throw new Error('配置组名称不能为空')
    }
    assertConfigGroup(group)
    const saved = structuredClone(group)
    const next = new Map(this.values)
    next.set(name, saved)
    writeFileSync(this.filename, JSON.stringify(Object.fromEntries(next), null, 2) + '\n', { mode: 0o600 })
    this.values.set(name, saved)
  }

  /**
   * 删除整个配置组及全部选项，写盘成功后再更新内存。
   * @param name 配置组名称。
   * @returns 无返回值。
   */
  unset(name: string): void {
    const next = new Map(this.values)
    next.delete(name)
    writeFileSync(this.filename, JSON.stringify(Object.fromEntries(next), null, 2) + '\n', { mode: 0o600 })
    this.values.delete(name)
  }
}
