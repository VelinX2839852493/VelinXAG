import { Context, Service } from '@deepseek-ai/cordis'
import { resolve } from 'node:path'
import { applyPwshTool } from './execute.ts'
import type { Config } from './type.ts'

export type { Config, PwshArgs } from './type.ts'

/** 终端工具入口。 */
export default class ToolPwshService extends Service {
    static inject = ['agentTools', 'sandbox']

    workspaceRoot = String.raw`C:\Users\28398\Desktop\test`

    constructor(ctx: Context, config: Config = {}) {
        super(ctx, 'toolPwsh')

        const workspaceRoot = resolve(
            config.workspaceRoot ?? this.workspaceRoot,
        )

        applyPwshTool(ctx, workspaceRoot)
    }
}
