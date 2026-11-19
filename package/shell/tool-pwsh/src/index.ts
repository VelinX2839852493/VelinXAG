/**
 * 注册 PowerShell 工具，为每次命令读取当前工作区目录。
 * @author VelinX
 * @date 2026-11-19
 */
import { Context, Service } from '@deepseek-ai/cordis'
import { resolveWorkspaceRoot } from 'settings'
import { applyPwshTool } from './execute.ts'
import type { Config } from './type.ts'

export type { Config, PwshArgs } from './type.ts'

/** 终端工具入口。 */
export default class ToolPwshService extends Service {
    static inject = ['agentTools', 'sandbox']

    /**
     * 注册可随工作区选择更新的终端工具。
     * @param ctx 工具所用的 Cordis 上下文。
     * @param config 未设置工作区时使用的插件配置。
     */
    constructor(ctx: Context, config: Config = {}) {
        super(ctx, 'toolPwsh')

        applyPwshTool(ctx, () => resolveWorkspaceRoot(ctx, config.workspaceRoot))
    }
}
