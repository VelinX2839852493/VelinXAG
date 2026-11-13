/**
 * 定义按会话检查和压缩历史的接口。
 * @author VelinX
 * @date 2026-11-13
 */
import type{Agent} from "agent"
import type { Message } from "llm";


export interface CompactionService {
    /** 检查并压缩指定会话，返回更新后的历史。 */
    compactIfNeeded(options: Agent): Promise<Message[]>;
}
