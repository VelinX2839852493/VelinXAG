/**
 * 定义 JSON 配置值、文件位置及读写接口，供同包的文件存储实现使用。
 * @author VelinX
 * @date 2026-11-14
 */

/** 可以写入 JSON 文件的配置值，支持整组配置及嵌套结构。 */
export type ConfigValue =
  | string
  | number
  | boolean
  | null
  | ConfigValue[]
  | { [key: string]: ConfigValue }

/** 本地配置文件的存储位置。 */
export interface Config {
  /** JSON 文件路径；相对路径以进程工作目录为基准。 */
  path?: string
}

/** 按配置名读取、保存和删除 JSON 配置的统一接口。 */
export interface CredentialsService {
  /**
   * 读取指定配置的副本，避免调用方直接修改内部数据。
   * @param name 配置名，例如 llm。
   * @returns JSON 配置值；未配置时返回 undefined。
   */
  resolve(name: string): ConfigValue | undefined

  /**
   * 保存配置并写入存储。
   * @param name 非空配置名。
   * @param value JSON 配置值，例如包含 URL、模型名和 Key 的对象。
   * @returns 无返回值。
   */
  set(name: string, value: ConfigValue): void

  /**
   * 删除配置并写入存储。
   * @param name 配置名。
   * @returns 无返回值。
   */
  unset(name: string): void
}
