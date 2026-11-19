/**
 * 注册文本文件工具，为每次调用读取当前工作区目录。
 * @author VelinX
 * @date 2026-11-19
 */
import { Context, Service } from '@deepseek-ai/cordis'
import { resolveWorkspaceRoot } from 'settings'
import { applyReadTool } from './read.ts'
import { applyWriteTool } from './write.ts'
import type { Config } from './type.ts'

export type { Config, ReadArgs, WriteArgs } from './type.ts'

/** 注册文件读取和写入工具。 */
export default class ToolFsService extends Service {
    static inject = ['agentTools', 'sandbox']

    /**
     * 注册共享当前工作区的读写工具。
     * @param ctx 工具所用的 Cordis 上下文。
     * @param config 未设置工作区时使用的插件配置。
     */
    constructor(ctx: Context, config: Config = {}) {
        super(ctx, 'toolFs')

        /** @returns 本次文本操作所用的工作区绝对路径。 */
        const getWorkspaceRoot = () => resolveWorkspaceRoot(ctx, config.workspaceRoot)

        applyReadTool(ctx, getWorkspaceRoot)
        applyWriteTool(ctx, getWorkspaceRoot)
    }
}
