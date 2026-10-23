

export interface AgentLoopService{
  chat(): Promise<string>
}