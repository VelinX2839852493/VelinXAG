/**
 * 驱动会话队列，按 turn → preStep → step 请求模型并执行工具。
 * 在每次请求前解析连接配置，并作为显式参数传给 LLM。
 * 工具异常反馈给模型，并为同批后续调用保存未执行结果。
 * 不完整的模型回复结束本轮并通知宿主，后续输入仍可继续。
 * @author VelinX
 * @date 2026-11-17
 */

import { Context, Service } from '@deepseek-ai/cordis'
import type { AgentLoopService, PreparedStep } from './type.ts'
import { HarnessError, parseLlmConnection, type Message } from 'llm'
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
  think: Agent['think'] = 'low'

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
   * @returns 最终回复正文；本步被拒绝或回复失败已处理时返回空字符串。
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
      if (assistant === undefined) return ''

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
      tools: assembly.tools,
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
   * @returns 完整助手消息；本轮回复失败已处理时返回 undefined，由 turn 结束本轮。
   */
  private async step(prepared: PreparedStep): Promise<(Message & { content: string }) | undefined> {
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
        assistant = await this.ctx.llm.chatStream({
          messages,
          tools: prepared.assembly.tools,
          connection,
          reasoningEffort: agent.think,
          onDelta: delta => this.ctx.emit('agent/stream', { sessionId: agent.sessionId, delta }),
        })
        break
      } catch (error) {
        const decision = await this.ctx.serial('agent/request-error', {
          agent,
          error,
          retry: ++retry,
        })
        if (decision?.kind === 'retry') continue
        if (this.abort?.signal.aborted) throw error

        if (error instanceof HarnessError && [
          'LLM_RESPONSE_INCOMPLETE',
          'LLM_OUTPUT_TRUNCATED',
          'LLM_CONTENT_FILTERED',
          'LLM_RESPONSE_ERROR',
        ].includes(error.code)) {
          await this.ctx.serial('agent/turn-error', {
            sessionId: agent.sessionId,
            message: error.message,
          })
          return undefined
        }

        throw error
      }
    }

    // 保留完整助手消息，包括工具调用与思考内容。
    agent.session.append(assistant)

    if (!assistant.tool_calls?.length) return assistant

    // 首次异常后暂停同批后续调用，仍按原顺序补齐每个调用的结果。
    let failedCallId: string | undefined
    for (const tool_call of assistant.tool_calls) {
      let content: Message['content']

      // 跳过判断先于参数解析，后续坏参数也不会继续解析或执行。
      if (failedCallId !== undefined) {
        content = JSON.stringify({
          ok: false,
          code: 'TOOL_NOT_EXECUTED',
          error: '同批前项调用异常，本调用未执行。请根据已有结果重新安排后续步骤。',
          failed_call_id: failedCallId,
        })
      } else {
        const result = await this.executeToolCall(tool_call)
        content = result.content
        if (result.failed) failedCallId = tool_call.id
      }

      // 会话保存位于工具异常捕获之外，保存失败仍向调用方传播。
      agent.session.append({
        role: 'tool',
        tool_call_id: tool_call.id,
        content,
      })
    }

    return assistant
  }

  /**
   * 解析并执行单个工具调用，将参数和执行异常转换为模型可见结果。
   * @param toolCall 模型提供的单次工具调用，包含名称、原始 JSON 参数和调用 ID。
   * @returns 工具正文及是否捕获异常；正常返回的错误正文仍视为未抛异常，会话写入由调用方负责。
   */
  private async executeToolCall(
    toolCall: NonNullable<Message['tool_calls']>[number],
  ): Promise<{ content: Message['content']; failed: boolean }> {
    let args: unknown
    try {
      args = JSON.parse(toolCall.function.arguments)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      return {
        failed: true,
        content: JSON.stringify({
          ok: false,
          code: 'TOOL_ARGUMENTS_INVALID_JSON',
          error: `工具参数不是合法 JSON：${detail}。请修正参数后重新调用。`,
        }),
      }
    }

    try {
      const result = await this.ctx.agentTools.execute(
        toolCall.function.name,
        args,
        { id: this.sessionId, agent: this, callId: toolCall.id },
      )
      return { content: result.content, failed: false }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      return {
        failed: true,
        content: JSON.stringify({
          ok: false,
          code: 'TOOL_EXECUTION_ERROR',
          error: `${detail}。可能已产生部分操作，先检查当前状态，避免直接重复有副作用的命令。`,
        }),
      }
    }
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
