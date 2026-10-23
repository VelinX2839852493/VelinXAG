
export interface Message {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
}


export interface LlmService{
    chat(messages: Message[]): Promise<Response>
}