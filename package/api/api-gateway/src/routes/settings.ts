/**
 * 将设置和模型配置的 HTTP 请求转交给应用 API。
 * @author VelinX
 * @date 2026-11-20
 */
import type { AppApi, LlmProfileInput } from 'app-api'
import { readJson, RequestError, writeJson, type Route, type RouteRequest } from '../http.ts'

/**
 * 注册设置查询、模型配置保存和切换的路由。
 * @param settings 应用的设置 API。
 * @returns 设置路由列表。
 */
export function createSettingsRoutes(settings: AppApi['settings']): Route[] {
    /**
     * 返回当前思考档位和工作区。
     * @param context 设置查询请求的上下文。
     * @returns 无返回值。
     */
    function getSettings({ response }: RouteRequest): void {
        writeJson(response, 200, {
            think: settings.listThinkOptions(),
            workspaces: settings.listWorkspaceProfiles(),
        })
    }

    /**
     * 返回模型配置名称和选中状态。
     * @param context 模型列表请求的上下文。
     * @returns 无返回值。
     */
    function listModels({ response }: RouteRequest): void {
        writeJson(response, 200, settings.listLlmProfiles())
    }

    /**
     * 保存模型配置并返回更新后的列表。
     * @param context 包含模型配置的请求上下文。
     * @returns 完成保存和响应后兑现的 Promise。
     */
    async function saveModel({ request, response }: RouteRequest): Promise<void> {
        const { name, apiUrl, model, apiKey } = await readJson(request)
        if (typeof name !== 'string' || !name.trim()
            || typeof apiUrl !== 'string' || typeof model !== 'string'
            || (apiKey !== undefined && typeof apiKey !== 'string')) {
            throw new RequestError(400, '请提供模型配置名称、接口地址、模型名和可选的密钥')
        }
        const input: LlmProfileInput = { apiUrl, model }
        if (apiKey !== undefined) input.apiKey = apiKey
        try {
            settings.saveLlmProfile(name, input)
        } catch (error) {
            if (error instanceof Error && 'code' in error && error.code === 'LLM_CONFIG_ERROR') {
                throw new RequestError(400, error.message)
            }
            throw error
        }
        writeJson(response, 200, settings.listLlmProfiles())
    }

    /**
     * 切换模型配置并返回更新后的列表。
     * @param context 包含配置名称的请求上下文。
     * @returns 完成切换和响应后兑现的 Promise。
     */
    async function selectModel({ request, response }: RouteRequest): Promise<void> {
        const { name } = await readJson(request)
        if (typeof name !== 'string' || !name.trim()) {
            throw new RequestError(400, 'name 必须是非空字符串')
        }
        if (!settings.listLlmProfiles().some(profile => profile.name === name)) {
            throw new RequestError(404, '该模型配置不存在')
        }
        settings.selectLlmProfile(name)
        writeJson(response, 200, settings.listLlmProfiles())
    }

    return [
        { method: 'GET', path: '/api/settings', handle: getSettings },
        { method: 'GET', path: '/api/settings/models', handle: listModels },
        { method: 'POST', path: '/api/settings/models', handle: saveModel },
        { method: 'PUT', path: '/api/settings/active-model', handle: selectModel },
    ]
}
