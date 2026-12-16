/**
 * 定义模型消息与 LLM 服务接口，供调用方和模型实现共同遵守。
 * 通过消息数组发送上下文，并异步返回 HTTP 响应。
 * @author VelinX
 * @date 2026-11-15
 */

/** 一条对话消息，包含发送角色和文本内容。 */
export interface Message {
  role: 'system' | 'user' | 'assistant' | 'tool'
  
  content: string | (
    | { type: 'text'; text: string }
    | {
      type: 'image_url'
      image_url: { url: string }
    }
  )[]
  
  // DeepSeek 返回的思考内容，使用工具时需要保留并回传。
  reasoning_content?: string

  // assistant 消息：模型请求执行的工具列表。
  tool_calls?: {
    id: string
    type: 'function'
    function: {
      name: string
      arguments: string
    }
  }[]

  // tool 消息：说明这个结果对应哪一次工具调用。
  tool_call_id?: string
}


/** 调用方提供的连接配置，不包含配置文件或存储服务依赖。 */
export interface LlmConnection {
  apiUrl: string
  model: string
  apiKey: string
}

/** 发送给模型的工具描述，不包含本地执行函数。 */
export interface ToolSchema {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

/** Chat Completions 流返回的单次增量，工具参数可能分多次到达。 */
export interface StreamDelta {
  content?: string
  reasoning_content?: string
  tool_calls?: {
    index: number
    id?: string
    function?: { name?: string; arguments?: string }
  }[]
}

export type ReasoningEffort = 'low' | 'medium' | 'high'

/** 单次生成参数，与宿主和会话无关。 */
export interface GenerateOptions {
  messages: Message[]
  tools?: ToolSchema[]
  connection: LlmConnection
  reasoningEffort?: ReasoningEffort
}

export interface StreamOptions extends GenerateOptions {
  /** 每个经过校验的增量到达时同步通知调用方。 */
  onDelta?: (delta: StreamDelta) => void
}

export interface LlmService {
  chat(options: GenerateOptions): Promise<Response>
  /** 通过完整性校验后返回组装好的助手消息。 */
  chatStream(options: StreamOptions): Promise<Message & { content: string }>
}
