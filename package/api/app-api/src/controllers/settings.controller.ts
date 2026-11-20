/**
 * 将模型、思考强度和工作区配置操作交给设置包，将连接测试交给 LLM 包。
 * @author VelinX
 * @date 2026-11-18
 */
import type { Context } from '@deepseek-ai/cordis'
import { parseLlmConnection, testLlmConnection, type LlmConnectionTestResult } from 'llm'
import {
    listWorkspaceProfiles,
    saveLlmProfile,
    saveWorkspaceProfile,
    selectWorkspaceProfile,
    type LlmProfileInput,
    type OptionInfo,
    type SettingsService,
    type WorkspaceProfile,
    type WorkspaceProfileInput,
} from 'settings'
import type { SettingsApi } from '../type.ts'

declare module '@deepseek-ai/cordis' {
    interface Events {
        'settings/workspace-change'(workspace: WorkspaceProfile): void
    }
}

/** 模型、思考强度和工作区配置的应用 API 实现。 */
export default class SettingsController implements SettingsApi {
    private readonly settings: SettingsService

    /**
     * 绑定通用配置存储及工作区通知。
     * @param ctx 提供设置服务和事件总线的应用上下文。
     */
    constructor(private readonly ctx: Context) {
        this.settings = ctx.settings
    }

    /** @returns 可选的思考强度及当前选择。 */
    readonly listThinkOptions = (): OptionInfo[] => this.settings.listOptions('think')

    /**
     * 切换并保存思考强度。
     * @param name 已配置的档位名称。
     * @returns 无返回值；档位不存在或写入失败时抛出错误。
     */
    readonly selectThinkOption = (name: string): void => this.settings.selectOption('think', name)

    /**
     * 列出已保存的模型配置。
     * @returns 配置名称和选中状态。首次保存前返回空列表。
     */
    readonly listLlmProfiles = (): OptionInfo[] =>
        this.settings.get('llm') ? this.settings.listOptions('llm') : []

    /**
     * 选中并持久化已有模型配置。
     * @param name 要选中的配置名称。
     * @returns 无返回值。
     */
    readonly selectLlmProfile = (name: string): void => this.settings.selectOption('llm', name)

    /**
     * 调用设置包保存指定模型配置。
     * @param name 要新建或更新的配置名称。
     * @param input API 地址、模型 ID 及可选的新密钥。
     * @returns 无返回值；保存失败时抛出设置包返回的错误。
     */
    readonly saveLlmProfile = (name: string, input: LlmProfileInput): void => saveLlmProfile(this.settings, name, input)

    /**
     * 使用当前模型配置发出连接测试请求。
     * @returns 本次请求从发出到完整回复的耗时。
     */
    readonly testLlmConnection = async (): Promise<LlmConnectionTestResult> => {
        const connection = parseLlmConnection(this.settings.getSelectedOption('llm'))
        return testLlmConnection(connection)
    }

    /** @returns 已保存的工作区及其选中状态。 */
    readonly listWorkspaceProfiles = (): WorkspaceProfile[] => listWorkspaceProfiles(this.settings)

    /**
     * 保存工作区，当前选中的配置保存成功后发布通知。
     * @param name 工作区配置名称。
     * @param input 要保存的目录。
     * @returns 已持久化的工作区配置。
     */
    readonly saveWorkspaceProfile = (name: string, input: WorkspaceProfileInput): WorkspaceProfile => {
        const workspace = saveWorkspaceProfile(this.settings, name, input)
        if (workspace.selected) this.notifyWorkspaceChange(workspace)
        return workspace
    }

    /**
     * 切换已有工作区并发布通知。
     * @param name 已保存的工作区名称。
     * @returns 已持久化的当前工作区配置。
     */
    readonly selectWorkspaceProfile = (name: string): WorkspaceProfile => {
        const workspace = selectWorkspaceProfile(this.settings, name)
        this.notifyWorkspaceChange(workspace)
        return workspace
    }

    /**
     * 订阅当前工作区的更新。
     * @param listener 接收当前工作区快照的宿主回调。
     * @returns 取消订阅函数。
     */
    readonly onWorkspaceChange = (listener: (workspace: WorkspaceProfile) => void): (() => void) =>
        this.ctx.on('settings/workspace-change', listener)

    /**
     * 发布已保存的配置，独立记录监听器错误。
     * @param workspace 已持久化的当前工作区。
     * @returns 无返回值。
     */
    private notifyWorkspaceChange(workspace: WorkspaceProfile): void {
        void this.ctx.parallel('settings/workspace-change', { ...workspace }).catch(error => {
            this.ctx.logger('api').error(error)
        })
    }
}
