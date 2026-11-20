/**
 * 定义应用宿主使用的会话、回复事件和设置接口。
 * 公开会话操作和消息数据，由 API 实现连接内部 Cordis 服务。
 * @author VelinX
 * @date 2026-11-18
 */
import type { AgentCancelCause, CancelOptions, agentOptions } from 'agent'
import type { LlmConnectionTestResult, Message } from 'llm'
import type { LlmProfileInput, OptionInfo, WorkspaceProfile, WorkspaceProfileInput } from 'settings'

export type { LlmConnectionTestResult } from 'llm'
export type { LlmProfileInput, WorkspaceProfile, WorkspaceProfileInput } from 'settings'

/** 用户提交的文本或文本与图片块。 */
export type ChatContent = Message['content']

/** 可显示在聊天历史中的消息。 */
export interface ChatMessage {
    role: 'user' | 'assistant'
    content: ChatContent
}

/** 宿主可显示的模型回复增量。 */
export interface ChatDelta {
    content?: string
    reasoning_content?: string
}

/** 已打开的会话入口，同一 ID 共享消息队列和运行状态。 */
export interface ChatSession {
    readonly id: string
    readonly status: 'idle' | 'running'

    /** 返回用户与助手的消息快照。 */
    history(): ChatMessage[]

    /** 将正文提交到下一轮，入队后立即返回。 */
    send(content: ChatContent): void

    /** 将正文提交到当前轮的下一步，入队后立即返回。 */
    steer(content: ChatContent): void

    /** 传入取消原因和队列选项，请求停止当前轮。 */
    cancel(cause?: AgentCancelCause, options?: CancelOptions): void

    /** 返回整个会话队列恢复空闲后的完成信号。 */
    whenIdle(): Promise<void>

    /** 传入增量回调并返回取消订阅函数。 */
    onStream(listener: (delta: ChatDelta) => void): () => void

    /** 传入最终回复回调并返回取消订阅函数。 */
    onTurnEnd(listener: (reply: string) => void): () => void

    /** 传入本轮失败原因回调并返回取消订阅函数。 */
    onTurnError(listener: (message: string) => void): () => void
}

/** 应用宿主可调用的会话入口。 */
export interface SessionApi {
    /** 按 ID 恢复并打开会话。默认使用设置中的档位，也可在首次打开时显式指定。 */
    open(sessionId: string, options?: agentOptions): Promise<ChatSession>
}

/** 应用宿主可调用的模型、思考强度和工作区配置操作。 */
export interface SettingsApi {
    /** 返回思考强度选项及其选中状态。 */
    listThinkOptions(): OptionInfo[]

    /** 选中并保存档位。使用全局设置的会话空闲后，下次提交消息时应用。 */
    selectThinkOption(name: string): void

    /** 返回已保存的模型配置名称和选中状态，首次保存前返回空列表。 */
    listLlmProfiles(): OptionInfo[]

    /** 按名称选中并保存已有模型配置。 */
    selectLlmProfile(name: string): void

    /**
     * 按名称新建或更新一份模型配置。首次保存时选中新配置。
     * @param name 模型配置名称。
     * @param input 要保存的连接字段。
     * @returns 无返回值；校验或持久化失败时抛出错误。
     */
    saveLlmProfile(name: string, input: LlmProfileInput): void

    /**
     * 发送一句问候来测试当前选中的模型配置。
     * @returns 本次非流式请求完成的耗时，单位为毫秒。
     */
    testLlmConnection(): Promise<LlmConnectionTestResult>

    /** 同步返回已保存的工作区名称、绝对目录和选中状态。首次保存前返回空数组。 */
    listWorkspaceProfiles(): WorkspaceProfile[]

    /**
     * 新建或更新工作区。第一份配置自动选中，后续保存保留当前选择。
     * @param name 工作区配置名称。
     * @param input 已存在的本地目录。
     * @returns 持久化完成后的配置；校验或写入失败时抛出错误。
     */
    saveWorkspaceProfile(name: string, input: WorkspaceProfileInput): WorkspaceProfile

    /**
     * 选中已有工作区，工具从下一次执行起使用该目录。
     * @param name 已保存的工作区名称。
     * @returns 持久化完成后的当前配置；校验或写入失败时抛出错误。
     */
    selectWorkspaceProfile(name: string): WorkspaceProfile

    /**
     * 保存当前工作区或切换选择成功后，通知宿主刷新当前工作区。
     * @param listener 接收已持久化的当前工作区快照。设置操作会独立完成。
     * @returns 取消订阅函数。
     */
    onWorkspaceChange(listener: (workspace: WorkspaceProfile) => void): () => void
}

/** 应用宿主可调用的后端操作总表。 */
export interface AppApi {
    readonly sessions: SessionApi
    readonly settings: SettingsApi
}
