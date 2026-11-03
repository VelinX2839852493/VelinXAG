
import { Context, Service } from '@deepseek-ai/cordis'
import type {
    AgentTool,
    ToolDefinition,
    ToolRunContext,
    agentToolService,
} from './type.ts'
import type { Message } from 'llm'

export type {
    ToolDefinition,
    ToolRunContext,
} from './type.ts'


declare module '@deepseek-ai/cordis' {
    /** 为 Cordis 上下文补充对话编排接口。 */
    interface Context {
        agentTools: agentToolService
    }
}

export default class agentToolServiceImpl extends Service implements agentToolService {
    
    private tools = new Map<string, AgentTool>()

    /**
     * 创建插件管理器，并注册到当前上下文。
     * @param ctx Cordis 提供的插件上下文。
     */
    constructor(ctx: Context) {
        super(ctx, 'agentTools')
    }
    append(tool: AgentTool): void {
        const name = tool.definition.function.name
        this.tools.set(name, tool)
    }
    assemble(): ToolDefinition[] {
        return [...this.tools.values()].map(tool => tool.definition)
    }
    execute(name: string, args: unknown, exec: ToolRunContext = {}): Promise<Message> {
        const tool = this.tools.get(name)
        if (!tool) {
            throw new Error(`Tool not found: ${name}`)
        }
        return tool.execute(args, exec)
    }

}



