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


/** 一个完整工具：模型说明和本地执行函数。 */
export interface AgentTool {
    definition: ToolDefinition

    /**
     * 执行工具。
     * @param args 模型传入、已经过 JSON 解析的参数，执行时仍需校验。
     * @returns 工具执行结果。
     */
    execute(args: unknown): Promise<Message>
}


export interface agentToolService {
    /** 注册一个工具。 */
    append(tool: AgentTool): void

    /** 返回发给模型的工具定义，不包含执行函数。 */
    assemble(): ToolDefinition[]

    /** 按名字执行工具。 */
    execute(name: string, args: unknown): Promise<Message>
}