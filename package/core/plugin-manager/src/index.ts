/**
 * 实现插件管理器接口，并通过 Cordis Service 注册为 ctx.pluginManager。
 * 当前 registerPlugin 方法仅输出启动提示，实际插件加载仍由启动层负责。
 * @author VelinX
 * @date 2026-10-23
 */
import { Context, Service } from '@deepseek-ai/cordis'
import type { PluginManagerService } from './type.ts'

declare module '@deepseek-ai/cordis' {
    /** 为 Cordis 上下文补充插件管理接口。 */
    interface Context {
        pluginManager: PluginManagerService
    }
}


/** 插件管理接口的启动提示实现。 */
export default class PluginManagerServiceImpl extends Service implements PluginManagerService {

    /**
     * 创建插件管理器，并注册到当前上下文。
     * @param ctx Cordis 提供的插件上下文。
     */
    constructor(ctx: Context) {
        super(ctx, 'pluginManager')
    }

    /**
     * 输出插件管理器启动提示。
     * @returns 无返回值。
     */
    registerPlugin(): void {
        console.log('插件管理已启动')
    }
    
}
