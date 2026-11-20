/**
 * 将应用会话操作转交给会话、持久化和 Agent 服务。
 * 首次打开会话时恢复历史，之后同一 ID 复用已创建的 Agent。
 * 创建 Agent 或唤醒空闲 Agent 时，从设置读取当前思考强度。
 * @author VelinX
 * @date 2026-11-18
 */
import type { Context } from '@deepseek-ai/cordis'
import type { agentOptions } from 'agent'
import type {} from 'agent-loop'
import type {} from 'session'
import type {} from 'session-persistence'
import { getThink } from 'settings'
import type { SessionApi, ChatSession, ChatDelta } from '../type.ts'

/** 会话 API 的控制器实现。 */
export default class SessionController implements SessionApi {
    private readonly opened = new Map<string, Promise<ChatSession>>()

    /**
     * 绑定会话操作所需的 Cordis 服务。
     * @param ctx 应用 API 的插件上下文。
     * @returns 当前会话控制器实例。
     */
    constructor(private readonly ctx: Context) {}

    /**
     * 复用同一会话的打开操作，读取失败时允许下一次重试。
     * @param sessionId 会话标识。
     * @param options 首次打开时可指定会话档位，省略时跟随全局设置。
     * @returns 已打开的会话入口。
     */
    readonly open = async (sessionId: string, options?: agentOptions): Promise<ChatSession> => {
        if (!sessionId.trim() || sessionId === '.' || sessionId === '..') {
            throw new Error('会话 ID 不能为空或目录段')
        }

        const existing = this.opened.get(sessionId)
        if (existing) return existing

        const pending = this.createSession(sessionId, options?.think).catch(error => {
            this.opened.delete(sessionId)
            throw error
        })
        this.opened.set(sessionId, pending)
        return pending
    }

    /**
     * 按 ID 加载磁盘历史，创建会话和对应的 Agent。
     * @param sessionId 已校验的会话标识。
     * @param think 宿主显式指定的档位，省略时跟随全局设置。
     * @returns 可提交输入、读取历史及订阅输出的会话入口。
     */
    private async createSession(sessionId: string, think?: agentOptions['think']): Promise<ChatSession> {
        const ctx = this.ctx
        const history = await ctx.sessionPersistence.read(sessionId)
        const initialThink = think ?? getThink(ctx.settings)
        const session = ctx.sessionStore.create(sessionId)
        session.restore(history)
        const agent = ctx.agentLoop.create(session, sessionId, { think: initialThink })

        /** 空闲会话在唤醒前应用最新设置，运行中的会话继续使用已有档位。 */
        const refreshThink = (): void => {
            if (think === undefined && agent.status === 'idle') agent.think = getThink(ctx.settings)
        }

        return {
            id: sessionId,
            get status() { return agent.status },
            history: () => structuredClone(agent.session.getHistory()
                .flatMap(({ role, content }) => role === 'user' || role === 'assistant' ? [{ role, content }] : [])),
            send: content => {
                refreshThink()
                agent.followup({ role: 'user', content })
            },
            steer: content => {
                refreshThink()
                agent.steer({ role: 'user', content })
            },
            cancel: (cause, options) => agent.cancel(cause, options),
            whenIdle: () => agent.whenIdle(),
            onStream: listener => ctx.on('agent/stream', ({ sessionId: id, delta }) => {
                if (id !== sessionId) return
                const visible: ChatDelta = {}
                if (delta.content !== undefined) visible.content = delta.content
                if (delta.reasoning_content !== undefined) visible.reasoning_content = delta.reasoning_content
                if (visible.content !== undefined || visible.reasoning_content !== undefined) listener(visible)
            }),
            onTurnEnd: listener => ctx.on('agent/turn-end', async ({ agent: source, assistant }) => {
                if (source === agent && typeof assistant.content === 'string') listener(assistant.content)
            }),
            onTurnError: listener => ctx.on('agent/turn-error', async ({ sessionId: id, message }) => {
                if (id === sessionId) listener(message)
            }),
        }
    }
}
