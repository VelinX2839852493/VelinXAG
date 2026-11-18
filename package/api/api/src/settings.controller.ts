/**
 * 将模型配置操作交给设置包，将连接测试交给 LLM 包。
 * @author VelinX
 * @date 2026-11-18
 */
import { parseLlmConnection, testLlmConnection, type LlmConnectionTestResult } from 'llm'
import type { OptionInfo, SettingsService } from 'settings'
import { saveLlmProfile, type LlmProfileInput } from 'settings/llm'
import type { SettingsApi } from './type.ts'

/** 模型配置的应用 API 实现。 */
export default class SettingsController implements SettingsApi {
    private readonly settings: SettingsService

    /**
     * 绑定通用配置存储。
     * @param settings 当前应用的设置服务。
     */
    constructor(settings: SettingsService) {
        this.settings = settings
    }

    /**
     * 列出已保存的模型配置。
     * @returns 配置名称和选中状态。
     */
    readonly listLlmProfiles = (): OptionInfo[] => this.settings.listOptions('llm')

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
}
