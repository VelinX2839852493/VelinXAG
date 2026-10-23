

export interface AgentLoopService{

  chat(prompt: string): Promise<string>
}