/**
 * 定义模型消息与 LLM 服务接口，供调用方和模型实现共同遵守。
 * 通过消息数组发送上下文，并异步返回 HTTP 响应。
 * @author VelinX
 * @date 2026-10-23
 */

/** 一条对话消息，包含发送角色和文本内容。 */
export interface Message {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string|(
        | { type: 'text'; text: string }
        | {
            type: 'image_url'
            image_url: { url: string }
        }
    )[]
}


/** 模型调用接口，由具体 LLM 服务实现。 */
export interface LlmService {
  /**
   * 发送对话消息并等待模型接口响应。
   * @param messages 按对话顺序排列的消息数组。
   * @returns 尚未读取正文的 HTTP 响应，调用方负责读取并处理状态码。
   */
  chat(messages: Message[]): Promise<Response>
}
