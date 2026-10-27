
import { Context, Service } from '@deepseek-ai/cordis'

export default class SystemPromptServiceImpl extends Service {
    static inject = ["systemPrompt"]

    private SystemPrompt = process.env.SystemPrompt


    /**
     * 创建插件管理器，并注册到当前上下文。
     * @param ctx Cordis 提供的插件上下文。
     */
    constructor(ctx: Context) {
        super(ctx, 'persona')
        if (this.SystemPrompt === undefined) {
            throw new Error('缺少环境变量 SystemPrompt')
        }
        ctx.systemPrompt.appendSections(this.SystemPrompt)
    }

}