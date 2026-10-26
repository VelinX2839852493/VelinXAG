
import type { SessionService } from "session";


export interface Agent{
    session: SessionService
    status:'idle'|'running'
}