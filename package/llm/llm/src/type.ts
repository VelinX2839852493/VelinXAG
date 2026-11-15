/**
 * 定义模型消息与 LLM 服务接口，供调用方和模型实现共同遵守。
 * 通过消息数组发送上下文，并异步返回 HTTP 响应。
 * @author VelinX
 * @date 2026-11-15
 */

import type { ToolDefinition } from "agent-tools/src/type.ts";
import type { Agent } from "agent/src/type.ts";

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

/** 模型调用接口，由具体 LLM 服务实现。 */
export interface LlmService {
  /**
   * 发送对话消息并等待模型接口响应。
   * @param messages 按对话顺序排列的消息数组。
   * @param connection 调用方已经解析的 URL、模型名和 Key。
   * @returns 尚未读取正文的 HTTP 响应，调用方负责读取并处理状态码。
   */
  chat(agent: Agent, messages: Message[], tools: ToolDefinition[], connection: LlmConnection): Promise<Response>

  /**
   * 发送流式对话请求，通过 agent/stream 事件推送增量。
   * @param connection 调用方已经解析的 URL、模型名和 Key。
   * @returns 流接收结束后组装完成的助手消息，正文为字符串。
   */
  chatStream(agent: Agent, messages: Message[], tools: ToolDefinition[], connection: LlmConnection): Promise<Message & { content: string }>
}


