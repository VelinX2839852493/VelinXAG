
import { Context, Service } from '@deepseek-ai/cordis'

export default class SystemPromptServiceImpl extends Service {
    static inject = ["systemPrompt"]
    /**
 * 创建插件管理器，并注册到当前上下文。
 * @param ctx Cordis 提供的插件上下文。
 */
    constructor(ctx: Context) {
        super(ctx, 'persona')
        ctx.systemPrompt.append("你喜欢吃米饭")
    }

}