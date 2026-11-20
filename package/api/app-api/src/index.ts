/**
 * 向 Cordis 注册 ctx.api，组装各模块的 Controller 并导出公开类型。
 * @author VelinX
 * @date 2026-11-18
 */
import { Context, Service } from '@deepseek-ai/cordis'
import SessionController from './controllers/session.controller.ts'
import SettingsController from './controllers/settings.controller.ts'
import type { AppApi } from './type.ts'

export type { AppApi, ChatContent, ChatDelta, ChatMessage, ChatSession, LlmConnectionTestResult, LlmProfileInput, WorkspaceProfile, WorkspaceProfileInput } from './type.ts'

declare module '@deepseek-ai/cordis' {
    interface Context {
        api: AppApi
    }
}

/** 应用 API 的 Cordis 实现。 */
export default class AppApiService extends Service implements AppApi {
    static inject = ['agentLoop', 'sessionStore', 'sessionPersistence', 'settings']

    readonly sessions: AppApi['sessions']
    readonly settings: AppApi['settings']

    /**
     * 注册应用 API 服务，由启动层加载。
     * @param ctx Cordis 插件上下文。
     * @returns 当前 API 服务实例。
     */
    constructor(ctx: Context) {
        super(ctx, 'api')
        this.sessions = new SessionController(this.ctx)
        this.settings = new SettingsController(this.ctx)
    }
}
