import type{Message} from "llm"


export interface CompactionService {
    compactIfNeeded(options: Message[]): Promise<boolean>;
}
