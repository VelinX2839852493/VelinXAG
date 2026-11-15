/**
 * 定义统一配置组、任意 JSON 选项正文、文件位置及读写接口。
 * @author VelinX
 * @date 2026-11-15
 */

/** 可保存为选项正文的 JSON 值，支持标量、数组及嵌套对象。 */
export type ConfigValue =
  | string
  | number
  | boolean
  | null
  | ConfigValue[]
  | { [key: string]: ConfigValue }

/** 所有配置组共用的结构；选项正文由使用方自由定义。 */
export interface ConfigGroup {
  /** 当前选中的选项名称，必须对应 profiles 中已保存的选项。 */
  active: string
  /** 非空的选项集合；单份配置可使用 default 作为选项名。 */
  profiles: Record<string, ConfigValue>
}

/** 本地配置文件的存储位置。 */
export interface Config {
  /** JSON 文件路径；相对路径以进程工作目录为基准。 */
  path?: string
}

/** 通用配置列表信息，不包含配置正文。 */
export interface OptionInfo {
  /** 选项名称，例如 thirdparty。 */
  name: string
  /** 是否为该配置组当前选中的选项。 */
  selected: boolean
}

/** 统一管理配置组、选项和当前选择，并将变更写入 JSON 文件。 */
export interface SettingsService {
  /**
   * 读取整个配置组的副本，包含当前选择和全部选项。
   * @param name 配置组名称，例如 llm。
   * @returns 配置组；未配置时返回 undefined。
   */
  get(name: string): ConfigGroup | undefined

  /**
   * 读取配置组当前选中的配置内容副本。
   * @param groupName 配置组名称，例如 llm。
   * @returns 当前选项的 JSON 正文；配置组不存在时返回 undefined。
   */
  getSelectedOption(groupName: string): ConfigValue | undefined

  /**
   * 列出配置组内保存的选项名称和选中状态。
   * @param groupName 配置组名称，例如 llm。
   * @returns 每项包含 name 和 selected；配置组不存在时抛出错误。
   */
  listOptions(groupName: string): OptionInfo[]

  /**
   * 切换并持久化配置组的当前选项。
   * @param groupName 配置组名称，例如 llm。
   * @param optionName 已保存的选项名称，例如 thirdparty。
   * @returns 无返回值；配置组或选项不存在时抛出错误。
   */
  selectOption(groupName: string, optionName: string): void

  /**
   * 校验并整体替换配置组，写盘成功后更新内存。
   * @param name 非空配置组名称。
   * @param group 包含有效 active 和非空 profiles 的完整配置组。
   * @returns 无返回值；配置组结构或 JSON 正文无效时抛出错误。
   */
  set(name: string, group: ConfigGroup): void

  /**
   * 删除整个配置组及其全部选项，并写入存储。
   * @param name 配置组名称。
   * @returns 无返回值。
   */
  unset(name: string): void
}
