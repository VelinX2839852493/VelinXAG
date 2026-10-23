import { Context,Service } from '@deepseek-ai/cordis'
import type{ PluginManagerService } from './type.ts'

declare module '@deepseek-ai/cordis' {
    interface Context {
        pluginManager: PluginManagerService
    }
}


export default class PluginManagerServiceImpl extends Service implements PluginManagerService {

    constructor(/*private*/ ctx: Context) {
        super(ctx, 'pluginManager')
    }

    registerPlugin(): void {
        console.log("插件管理已启动")
    }
    
}