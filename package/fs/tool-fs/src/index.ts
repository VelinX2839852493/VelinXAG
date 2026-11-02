import { Context, Service } from '@deepseek-ai/cordis'
import { resolve } from 'node:path'
import { applyReadTool } from './read.ts'
import { applyWriteTool } from './write.ts'
import type { Config } from './type.ts'

export type { Config, ReadArgs, WriteArgs } from './type.ts'

/** 注册文件读取和写入工具。 */
export default class ToolFsService extends Service {
    static inject = ['agentTools', 'sandbox']

    workspaceRoot = String.raw`C:\Users\28398\Desktop\test`

    constructor(ctx: Context, config: Config = {}) {
        super(ctx, 'toolFs')

        const workspaceRoot = resolve(config.workspaceRoot ?? this.workspaceRoot)

        applyReadTool(ctx, workspaceRoot)
        applyWriteTool(ctx, workspaceRoot)
    }
}