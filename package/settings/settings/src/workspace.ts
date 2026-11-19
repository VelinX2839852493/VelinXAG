/**
 * 管理命名工作区及当前选择，为本地工具解析本次调用使用的工作目录。
 * @author VelinX
 * @date 2026-11-19
 */
import type { Context } from '@deepseek-ai/cordis'
import { mkdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ConfigValue, SettingsService } from './type.ts'

const GROUP = 'workspace'
const DEFAULT_ROOT = 'woker'

/** 保存工作区时提交的目录。 */
export interface WorkspaceProfileInput {
    /** 已存在的本地目录；相对路径以应用进程的工作目录为基准。 */
    root: string
}

/** 宿主可显示的工作区配置。 */
export interface WorkspaceProfile {
    readonly name: string
    readonly root: string
    readonly selected: boolean
}

/**
 * 解析工作区配置正文，供业务读取已保存的目录。
 * @param value 工作区选项的 JSON 正文。
 * @returns 绝对目录路径；配置缺少有效路径时抛出错误。
 */
function readRoot(value: ConfigValue): string {
    if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.root !== 'string' || !value.root.trim()) {
        throw new Error('工作区目录不能为空')
    }
    return resolve(value.root)
}

/**
 * 校验工作区目录可用，再允许保存或选中。
 * @param root 已解析的绝对路径。
 * @returns 无返回值；目录不存在或无法访问时抛出错误。
 */
function assertDirectory(root: string): void {
    if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
        throw new Error(`工作区路径必须是已存在的目录：${root}`)
    }
}

/**
 * 列出工作区及其选中状态，即使某个目录后来被移走也可查看配置。
 * @param settings 通用设置服务。
 * @returns 工作区配置列表；首次保存前返回空数组。
 */
export function listWorkspaceProfiles(settings: SettingsService): WorkspaceProfile[] {
    const group = settings.get(GROUP)
    return group ? Object.entries(group.profiles).map(([name, value]) => ({
        name,
        root: readRoot(value),
        selected: group.active === name,
    })) : []
}

/**
 * 新建或更新命名工作区，首次保存时设为当前选择。
 * @param settings 通用设置服务。
 * @param name 工作区配置名称。
 * @param input 要保存的本地目录。
 * @returns 持久化完成后的工作区配置；输入或写盘失败时抛出错误。
 */
export function saveWorkspaceProfile(settings: SettingsService, name: string, input: WorkspaceProfileInput): WorkspaceProfile {
    if (!name.trim()) throw new Error('工作区名称不能为空')
    const root = readRoot({ root: input.root })
    assertDirectory(root)

    const group = settings.get(GROUP)
    const active = group?.active ?? name
    settings.set(GROUP, { active, profiles: { ...group?.profiles, [name]: { root } } })
    return { name, root, selected: active === name }
}

/**
 * 选中已有工作区，校验目标目录后持久化选择。
 * @param settings 通用设置服务。
 * @param name 要选中的工作区名称。
 * @returns 持久化完成后的当前工作区配置；校验或写盘失败时抛出错误。
 */
export function selectWorkspaceProfile(settings: SettingsService, name: string): WorkspaceProfile {
    const group = settings.get(GROUP)
    if (!group || !Object.hasOwn(group.profiles, name)) throw new Error(`工作区不存在：${name}`)
    const root = readRoot(group.profiles[name]!)
    assertDirectory(root)
    settings.selectOption(GROUP, name)
    return { name, root, selected: true }
}

/**
 * 为一次工具调用读取当前工作区。使用默认目录时按需创建根目录下的 woker。
 * @param ctx 工具的 Cordis 上下文，设置服务按需读取。
 * @param fallback 未保存工作区时使用的插件目录。
 * @returns 本次工具调用使用的绝对目录路径。
 */
export function resolveWorkspaceRoot(ctx: Context, fallback?: string): string {
    const settings = ctx.get('settings') as SettingsService | undefined
    const selected = settings?.getSelectedOption(GROUP)
    if (selected !== undefined) return readRoot(selected)
    if (fallback !== undefined) return resolve(fallback)

    const root = resolve(DEFAULT_ROOT)
    mkdirSync(root, { recursive: true })
    return root
}
