import type { PromptSection, SystemPromptService } from './type.ts'
import { Context, Service } from '@deepseek-ai/cordis'

declare module '@deepseek-ai/cordis' {
    /** 为 Cordis 上下文补充对话编排接口。 */
    interface Context {
        systemPrompt: SystemPromptService
    }
}

export default class SystemPromptServiceImpl extends Service implements SystemPromptService {

    private sections: PromptSection[] = []
    /**
     * 创建插件管理器，并注册到当前上下文。
     * @param ctx Cordis 提供的插件上下文。
     */
    constructor(ctx: Context) {
        super(ctx, 'systemPrompt')
        this.sections.push("你是cloude，帮助用户完成任务。")
    }

    append(section: PromptSection): void {
        this.sections.push(section)
    }
    assemble(): string {
        return this.sections
            .map(section => typeof section === 'function' ? section() : section)
            .join('\n')
    }
}
