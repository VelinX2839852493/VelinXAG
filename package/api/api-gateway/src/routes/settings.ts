/**
 * 将设置请求转交给应用 API，并转发当前工作区的变更事件。
 * @author VelinX
 * @date 2026-11-20
 */
import type { AppApi, LlmProfileInput, WorkspaceProfile } from 'app-api'
import { readJson, RequestError, writeJson, type Route, type RouteRequest } from '../http.ts'

/**
 * 从切换配置的请求中读取名称。
 * @param request 包含 name 字段的 HTTP 请求。
 * @returns 应用 API 可使用的配置名称。
 */
async function readName(request: RouteRequest['request']): Promise<string> {
    const { name } = await readJson(request)
    if (typeof name !== 'string' || !name.trim()) {
        throw new RequestError(400, 'name 必须是非空字符串')
    }
    return name
}

/**
 * 执行工作区设置操作，并将已知输入错误转为 HTTP 响应。
 * @param operation 保存或切换工作区的应用 API 调用。
 * @returns 保存后的工作区。
 */
function updateWorkspace(operation: () => WorkspaceProfile): WorkspaceProfile {
    try {
        return operation()
    } catch (error) {
        if (error instanceof Error && error.message.startsWith('工作区不存在：')) {
            throw new RequestError(404, '该工作区配置不存在')
        }
        if (error instanceof Error && error.message.startsWith('工作区路径必须是已存在的目录：')) {
            throw new RequestError(400, '工作区路径必须是已存在的目录')
        }
        throw error
    }
}

/**
 * 注册思考档位、模型配置和工作区的设置路由。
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
     * 切换思考档位并返回更新后的选项。
     * @param context 包含档位名称的请求上下文。
     * @returns 响应写入后兑现的 Promise。
     */
    async function selectThink({ request, response }: RouteRequest): Promise<void> {
        const name = await readName(request)
        if (!settings.listThinkOptions().some(option => option.name === name)) {
            throw new RequestError(404, '该思考档位不存在')
        }
        settings.selectThinkOption(name)
        writeJson(response, 200, settings.listThinkOptions())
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
        const name = await readName(request)
        if (!settings.listLlmProfiles().some(profile => profile.name === name)) {
            throw new RequestError(404, '该模型配置不存在')
        }
        settings.selectLlmProfile(name)
        writeJson(response, 200, settings.listLlmProfiles())
    }

    /**
     * 测试当前模型配置并返回连接耗时。
     * @param context 模型连接测试请求的上下文。
     * @returns 测试结束并写入响应后兑现的 Promise。
     */
    async function testModel({ response }: RouteRequest): Promise<void> {
        try {
            writeJson(response, 200, await settings.testLlmConnection())
        } catch (error) {
            if (error instanceof Error && 'code' in error && typeof error.code === 'string'
                && error.code.startsWith('LLM_')) {
                throw new RequestError(error.code === 'LLM_CONFIG_ERROR' ? 400 : 502, error.message)
            }
            throw error
        }
    }

    /**
     * 保存命名工作区并返回已保存的配置。
     * @param context 包含工作区名称和目录的请求上下文。
     * @returns 响应写入后兑现的 Promise。
     */
    async function saveWorkspace({ request, response }: RouteRequest): Promise<void> {
        const { name, root } = await readJson(request)
        if (typeof name !== 'string' || !name.trim() || typeof root !== 'string' || !root.trim()) {
            throw new RequestError(400, '请提供工作区名称和目录')
        }
        writeJson(response, 200, updateWorkspace(() => settings.saveWorkspaceProfile(name, { root })))
    }

    /**
     * 切换当前工作区并返回已选中的配置。
     * @param context 包含工作区名称的请求上下文。
     * @returns 响应写入后兑现的 Promise。
     */
    async function selectWorkspace({ request, response }: RouteRequest): Promise<void> {
        const name = await readName(request)
        writeJson(response, 200, updateWorkspace(() => settings.selectWorkspaceProfile(name)))
    }

    /**
     * 向客户端推送当前工作区的快照和后续变更。
     * @param context 工作区事件流请求的上下文。
     * @returns 建立订阅后返回，连接继续保持。
     */
    function followWorkspace({ response }: RouteRequest): void {
        const current = settings.listWorkspaceProfiles().find(workspace => workspace.selected) ?? null
        response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' })
        const unsubscribe = settings.onWorkspaceChange(workspace => {
            if (response.destroyed) return
            response.write(`event: workspace-change\ndata: ${JSON.stringify(workspace)}\n\n`)
        })
        response.once('close', unsubscribe)
        response.write(`event: ready\ndata: ${JSON.stringify(current)}\n\n`)
    }

    return [
        { method: 'GET', path: '/api/settings', handle: getSettings },
        { method: 'PUT', path: '/api/settings/think', handle: selectThink },
        { method: 'GET', path: '/api/settings/models', handle: listModels },
        { method: 'POST', path: '/api/settings/models', handle: saveModel },
        { method: 'PUT', path: '/api/settings/active-model', handle: selectModel },
        { method: 'POST', path: '/api/settings/models/test', handle: testModel },
        { method: 'POST', path: '/api/settings/workspaces', handle: saveWorkspace },
        { method: 'PUT', path: '/api/settings/active-workspace', handle: selectWorkspace },
        { method: 'GET', path: '/api/settings/workspaces/events', handle: followWorkspace },
    ]
}
