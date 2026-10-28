
import type { SessionService } from "session";


export interface Agent{
    session: SessionService
    status:'idle'|'running'
    think: 'low' | 'medium' | 'high',
    sessionId: string
}