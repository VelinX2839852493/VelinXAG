/**
 * 定义按会话检查和压缩历史的接口。
 * @author VelinX
 * @date 2026-11-13
 */
import type{Agent} from "agent"
import type { Message, ToolDefinition } from "llm";


export interface CompactionService {
    /**
     * 检查并压缩指定会话。
     * @param agent 当前 Agent 和会话。
     * @param tools 本次请求的工具定义，可以省略。
     * @returns 用于本次模型请求的会话历史。
     */
    compactIfNeeded(agent: Agent, tools?: readonly ToolDefinition[]): Promise<Message[]>;
}
