/**
 * 驱动会话队列，按 turn → preStep → step 请求模型并执行工具。
 * 在每次请求前解析连接配置，并作为显式参数传给 LLM。
 * @author VelinX
 * @date 2026-11-15
 */

import { Context, Service } from '@deepseek-ai/cordis'
import type { AgentLoopService, PreparedStep } from './type.ts'
import { parseLlmConnection, type Message } from 'llm'
import type {} from 'settings'
import type { Agent, AgentCancelCause, CancelOptions, Inbox, InboxTarget, agentOptions } from "agent"
import type { SessionService } from 'session'

declare module '@deepseek-ai/cordis' {
  interface Context {
    agentLoop: AgentLoopService
  }
}

/** 创建绑定会话的 Agent，并向 Cordis 注册服务。 */
export default class AgentLoopServiceImpl extends Service implements AgentLoopService {
  static inject = ['llm', 'systemPrompt', 'agentTools', 'settings']

  /** 注册 agentLoop 服务。 */
  constructor(ctx: Context) {
    super(ctx, 'agentLoop')
  }

  /**
   * 创建 Agent，此时不发起模型请求。
   * @param session 会话服务。
   * @param sessionId 会话标识。
   * @param agentOptions Agent 配置。
   * @returns 绑定该会话的 Agent。
   */
  create(session: SessionService, sessionId: string, agentOptions: agentOptions): Agent {
    return new ReactLoopAgent(this.ctx, session, sessionId, agentOptions)
  }
}

/** 一个实例维护一个会话的消息队列与驱动器。 */
export class ReactLoopAgent implements Agent {
  session: SessionService
  sessionId: string
  status: 'idle' | 'running' = 'idle'
  think: 'low' | 'medium' | 'high' = 'low'

  /** 普通输入留给下一轮，补充输入在当前轮的下一步消费。 */
  inbox: Inbox = {
    nextTurn: [],
    nextStep: [],
  }
  /** 当前驱动器的完成信号，供 whenIdle 等待。 */
  private activityDone: Promise<void> = Promise.resolve()
  /** 外层循环持有本轮停止信号，下一轮重新创建。 */
  private abort: AbortController | undefined

  private ctx: Context

  /**
   * 绑定上下文、会话及配置。
   * @param ctx 插件上下文。
   * @param session 会话服务。
   * @param sessionId 会话标识。
   * @param agentOptions Agent 配置。
   */
  constructor(ctx: Context, session: SessionService, sessionId: string, agentOptions: agentOptions) {
    this.ctx = ctx
    this.session = session
    this.sessionId = sessionId
    this.think = agentOptions.think
  }

  /** 将消息排入下一轮。 */
  followup(message: Message): void {
    this.send(message, 'next-turn')
  }

  /** 为当前任务补充下一步输入。 */
  steer(message: Message): void {
    this.send(message, 'next-step')
  }

  /**
   * 通知当前轮停止，运行状态由驱动器完成收尾后更新。
   * @param cause 取消来源，默认用户取消。
   * @param options keepInbox 为 true 时仅保留队列，不自动续跑。
   * @returns 无；调用 whenIdle 等待工具和驱动器退出。
   */
  cancel(cause: AgentCancelCause = { kind: 'user' }, options: CancelOptions = {}): void {
    if (!options.keepInbox) {
      this.inbox.nextTurn.length = 0
      this.inbox.nextStep.length = 0
    }
    this.abort?.abort(cause)
  }

  /** 等待驱动器完全空闲；期间若驱动器更换，则继续等待。 */
  async whenIdle(): Promise<void> {
    let activity: Promise<void>

    do {
      activity = this.activityDone
      await activity
    } while (activity !== this.activityDone)
  }

  /** 入队，并在空闲时唤醒驱动器。 */
  private send(message: Message, target: InboxTarget): void {
    // 旧轮已经取消时，新补充输入也必须留给下一轮。
    if (this.abort?.signal.aborted) target = 'next-turn'
    if (target === 'next-turn') {
      this.inbox.nextTurn.push(message)
    } else {
      this.inbox.nextStep.push(message)
    }

    this.wakeDriver()
  }

  /** 同一实例只启动一个驱动器。 */
  private wakeDriver(): void {
    if (this.status === 'running') return

    this.status = 'running'
    this.abort = new AbortController()
    this.activityDone = this.kick()
  }

  /** 顺序处理队列中的轮次，退出时恢复空闲状态。 */
  private async kick(): Promise<void> {
    try {
      while (
        this.inbox.nextTurn.length > 0 ||
        this.inbox.nextStep.length > 0
      ) {
        await this.turn()
      }
    } catch (error) {
      // 用户取消是正常停止，其余失败保持原来的错误语义。
      if (!this.abort?.signal.aborted) throw error
    } finally {
      this.abort = undefined
      this.status = 'idle'
    }
  }

  /**
   * 驱动一轮对话，直到没有工具调用和补充输入。
   * @returns 最终回复正文；本步被拒绝时返回空字符串。
   */
  private async turn(): Promise<string> {
    const agent = this

    let prompt: Message['content'] = ''

    let target: InboxTarget = 'next-turn'
    while (true) {

      // 预处理本步输入。
      const prepared = await this.preStep(target, agent)

      // 保留首步原始输入，后续补充消息不覆盖 turn-end 的 prompt。
      if (target === 'next-turn') {
        prompt = prepared.inputs[prepared.inputs.length - 1]?.content ?? ''
      }

      // 本步被拒绝，直接返回空字符串，结束本轮。
      if (prepared.kind === 'reject') return ''

      // step/start 边界：准入通过，开始本步执行。
      const assistant = await this.step(prepared)

      if (!assistant.tool_calls?.length) {
        // 回复期间收到补充输入时，继续当前轮。
        if (this.inbox.nextStep.length > 0) {
          target = 'next-step'
          continue
        }

        //结束本轮，触发 turn-end 事件，供插件记录或处理。
        await this.ctx.serial('agent/turn-end', {
          agent,
          prompt,
          assistant,
        })

        return assistant.content
      }

      // 工具结果已保存，下一步消费补充输入并再次请求模型。
      target = 'next-step'
    }
  }

  /**
   * 领取、预处理并保存输入，组装请求数据和准入决定。
   * @param target 首步取 next-turn，后续步骤取 next-step。
   * @param agent 当前 Agent。
   * @returns 准入决定、本步输入及处理后的请求数据。
   */
  private async preStep(target: InboxTarget, agent: Agent): Promise<PreparedStep> {
    // 先检查上一轮是否已取消，保留的队列不能直接开启新一轮。
    this.abort!.signal.throwIfAborted()
    if (target === 'next-turn') this.abort = new AbortController()
    const signal = this.abort!.signal

    //从消息队列取消息
    const inputs = this.claim(target)

    for (const message of inputs) {

      //取出每个的消息内容
      const payload = {
        agent,
        content: message.content,
      }

      //预处理取出的消息
      await this.ctx.serial('agent/pre-message', payload)
      signal.throwIfAborted()

      //存入历史
      agent.session.append({
        role: 'user',
        content: payload.content,
      })
    }

    //组装提示词
    const prompt = this.ctx.systemPrompt.assemble()

    //组装系统提示词+动态提示词+工具
    const assembly = {
      system: prompt.system,
      context: prompt.context,
      tools: this.ctx.agentTools.assemble(),
    }

    // 先更新动态上下文，再读取本次请求历史。
    agent.session.setContextSnapshot(assembly.context)

    const payload = {
      agent,
      memory: agent.session.getHistory().slice(),
    }

    //系统提示词装入
    const systems: Message = { role: 'system', content: assembly.system }
    agent.session.setRequestHeader(systems)

    // 插件可替换请求历史，或返回 reject 拒绝本步。
    const decision = await this.ctx.serial('agent/pre-step', payload)
    signal.throwIfAborted()

    let kind: 'enter' | 'reject' = 'enter'
    if (decision && decision.kind === 'reject') kind = 'reject'

    return {
      kind,
      inputs,
      assembly,
      memory: payload.memory
    }
  }

  /**
   * 请求模型，保存助手消息，并执行本次工具调用。
   * @param prepared 本步准备数据。
   * @returns 完整助手消息，由 turn 判断是否结束本轮。
   */
  private async step(prepared: PreparedStep): Promise<Message & { content: string }> {
    const agent = this

    const messages: Message[] = [
      {
        role: 'system',
        content: prepared.assembly.system,
      },
      ...prepared.memory
    ]

    let assistant: Message & { content: string }
    let retry = 0

    // 仅模型请求参与重试，成功后才保存消息和执行工具。
    while (true) {
      try {
        const connection = parseLlmConnection(this.ctx.settings.getSelectedOption('llm'))
        assistant = await this.ctx.llm.chatStream(agent, messages, prepared.assembly.tools, connection)
        break
      } catch (error) {
        const decision = await this.ctx.serial('agent/request-error', {
          agent,
          error,
          retry: ++retry,
        })
        if (decision?.kind !== 'retry') throw error
      }
    }

    // 保留完整助手消息，包括工具调用与思考内容。
    agent.session.append(assistant)

    if (!assistant.tool_calls?.length) return assistant

    // 按模型给出的顺序执行工具，用调用 ID 关联结果。
    for (const tool_call of assistant.tool_calls) {
      const resule = await this.ctx.agentTools.execute(
        tool_call.function.name,
        JSON.parse(tool_call.function.arguments),
        { id: agent.sessionId, agent: agent, callId: tool_call.id }
      )

      agent.session.append({
        role: 'tool',
        tool_call_id: tool_call.id,
        content: resule.content,
      })
    }

    return assistant
  }

  /**
   * 先取全部补充输入，新轮次再额外取一条普通输入。
   * @param target 本步的消费边界。
   * @returns 已从队列移除的消息。
   */
  private claim(target: InboxTarget): Message[] {
    const messages = this.inbox.nextStep.splice(
      0,
      this.inbox.nextStep.length,
    )

    if (target === 'next-turn') {
      const nextTurn = this.inbox.nextTurn.splice(0, 1)

      messages.push(...nextTurn)
    }

    return messages
  }
}
