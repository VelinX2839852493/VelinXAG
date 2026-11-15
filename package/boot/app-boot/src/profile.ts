/**
 * 读取 UTF-8 YAML 插件配置，提取各 insert 列表中的插件条目。
 * 当前仅支持 insert 列表，不执行完整的 DSH 补丁层合并。
 * @author VelinX
 * @date 2026-10-23
 */
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'

/** 插件配置条目：id 标识配置行，name 指定可导入的 npm 包名。 */
export interface DesktopPlugin {
    id: string
    name: string
    required:boolean
    /** 传给插件的初始化参数，例如 settings 文件路径。 */
    config?: Record<string, unknown>
}

/** 当前支持的补丁结构，每一层包含一个插件插入列表。 */
interface PluginPatch {
  insert: DesktopPlugin[]
}

/**
 * 读取插件配置文件并按 YAML 中的顺序展开插件列表。
 * @param path 配置文件路径；相对路径以进程工作目录为基准。
 * @returns 按各 insert 列表顺序排列的插件条目。
 * @throws 文件读取失败或 YAML 解析失败时抛出错误。
 */
export function readDesktopPlugins(path: string): DesktopPlugin[] {
  const content = readFileSync(path, 'utf8')
  const patches = parse(content) as PluginPatch[]

  return patches.flatMap(patch => patch.insert)
}
