
import { Context, Service } from '@deepseek-ai/cordis'

export default class SystemPromptServiceImpl extends Service {
    static inject = ["agentTools"]

    /**
     * 创建插件管理器，并注册到当前上下文。
     * @param ctx Cordis 提供的插件上下文。
     */
    constructor(ctx: Context) {
        super(ctx, 'time')
        ctx.agentTools.append({
            definition: {
                type: 'function',
                function: {
                    name: 'get_current_time',
                    description: '获取当前北京时间',
                    parameters: {
                        type: 'object',
                        properties: {},
                        additionalProperties: false,
                    },
                },
            },

            async execute() {
                return {
                    time: new Date().toLocaleString('zh-CN', {
                        timeZone: 'Asia/Shanghai',
                    }),
                }
            },
        })
    }

}