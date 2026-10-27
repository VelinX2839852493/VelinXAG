import type{Agent} from "agent"


export interface CompactionService {
    compactIfNeeded(options: Agent): Promise<boolean>;
}
