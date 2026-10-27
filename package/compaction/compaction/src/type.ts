import type{Agent} from "agent"
import type { Message } from "llm";


export interface CompactionService {
    compactIfNeeded(options: Agent): Promise<Message[]>;
}
