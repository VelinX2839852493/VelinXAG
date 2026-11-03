import type { Message } from "llm"

//单个工具定义
export interface ToolDefinition {
    type: 'function'
    function: {
        name: string
        description: string
        parameters: Record<string, unknown>
    }
}


/** 框架提供的工具执行上下文，不参与模型参数。 */
export interface ToolRunContext {
    /** 当前会话 ID；脱离会话直接调用工具时可不提供。 */
    id?: string
}

/** 一个完整工具：模型说明和本地执行函数。 */
export interface AgentTool {
    definition: ToolDefinition

    /**
     * 执行工具。
     * @param args 模型传入、已经过 JSON 解析的参数，执行时仍需校验。
     * @param exec 框架传入的执行上下文。
     * @returns 工具执行结果。
     */
    execute(args: unknown, exec: ToolRunContext): Promise<Message>
}


export interface agentToolService {
    /** 注册一个工具。 */
    append(tool: AgentTool): void

    /** 返回发给模型的工具定义，不包含执行函数。 */
    assemble(): ToolDefinition[]

    /** 按名字执行工具，并传递执行上下文；直接调用时默认使用空上下文。 */
    execute(name: string, args: unknown, exec?: ToolRunContext): Promise<Message>
}
