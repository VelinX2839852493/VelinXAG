/**
 * 实现带消息队列的 Agent 循环：接收输入、组装上下文、请求模型、执行工具。
 * 入口 followup/steer → send → wakeDriver → kick → turn → preStep → step。
 * kick 顺序处理多轮任务；turn 决定何时结束一轮，step 请求模型并执行本次工具调用。
 * @author VelinX
 * @date 2026-11-12
 */

import { Context, Service } from '@deepseek-ai/cordis'
import type { AgentLoopService, PreparedStep } from './type.ts'
import type { Message } from 'llm'
import type { Agent, Inbox, InboxTarget, agentOptions } from "agent"
import type { SessionService } from 'session'


declare module '@deepseek-ai/cordis' {
  /** 为 Cordis 上下文补充对话编排接口。 */
  interface Context {
    agentLoop: AgentLoopService
  }
}

/** 服务工厂：实现 AgentLoopService，具体的队列和对话逻辑交给 ReactLoopAgent。 */
export default class AgentLoopServiceImpl extends Service implements AgentLoopService {

  static inject = ['llm', 'systemPrompt', 'agentTools']

  /**
   * 创建对话编排服务，并注册到当前上下文。
   * @param ctx Cordis 提供的插件上下文。
   */
  constructor(ctx: Context) {
    super(ctx, 'agentLoop')
  }
  
  /**
   * 创建绑定指定会话的 Agent。
   * @param session 会话服务。
   * @param sessionId 会话标识。
   * @param agentOptions Agent 配置，当前读取 think 作为模型思考强度。
   * @returns 实现 Agent 接口的具体实例。
   */
  create(session: SessionService, sessionId: string, agentOptions: agentOptions): Agent {
    return new ReactLoopAgent(this.ctx, session, sessionId, agentOptions)
    // 返回的是绑定这些参数的新 Agent；创建本身不提交消息、不发起模型请求。
  }

}


/** Agent 接口的具体实现；一个实例维护一个会话的队列和当前驱动器。 */
export class ReactLoopAgent implements Agent {

  session: SessionService
  sessionId: string
  status: 'idle' | 'running' = 'idle'
  think: 'low' | 'medium' | 'high' = 'low'

  /** 普通输入等待下一轮；补充输入可在当前轮的下一次模型请求前消费。 */
  inbox: Inbox = {
    nextTurn: [],
    nextStep: [],
  }
  private activityDone: Promise<void> = Promise.resolve()
  // 行为说明：Promise.resolve 来自 JavaScript，不传参数，返回已经成功完成、结果为 undefined 的 Promise。
  // 例如刚创建 Agent 就调用 whenIdle()，不需要等一轮尚不存在的任务。
  // private 限定此字段只供类内部使用；Promise<void> 表示完成时不携带回复内容。
  private ctx: Context

  /**
   * 绑定当前 Agent 使用的上下文和会话。
   * @param ctx 插件上下文。
   * @param session 当前会话。
   * @param sessionId 会话标识。
   * @param agentOptions Agent 配置，think 指定后续模型请求的思考强度。
   */
  constructor(ctx: Context, session: SessionService, sessionId: string, agentOptions: agentOptions) {
    this.ctx = ctx
    this.session = session
    this.sessionId = sessionId
    this.think = agentOptions.think
  }


  /**
   * 提交普通任务。
   * @param message 用户消息。
   * @returns 无；任务进入下一轮队列。
   */
  followup(message: Message): void {
    this.send(message, 'next-turn')
    // 本类 send：传入消息和队列名，无返回值；例如 A、B 依次提交后会分两轮领取。
  }

  /**
   * 补充当前任务。
   * @param message 用户消息。
   * @returns 无；消息进入下一步队列。
   */
  steer(message: Message): void {
    this.send(message, 'next-step')
    // 本类 send：补充消息进入 nextStep；例如模型正在回答 A 时，可在下一步读到补充 B。
  }


  /**
   * 等待当前驱动器结束；期间若启动了新驱动器，继续等待。
   * @param 无。
   * @returns Agent 空闲后完成。
   * @throws 驱动器中的模型、工具或插件调用失败时，等待也会失败。
   */
  async whenIdle(): Promise<void> {
    let activity: Promise<void>

    do {
      activity = this.activityDone // 记住当前要等的 Promise
      await activity
      // async 让函数返回 Promise；await 等待 activity 完成，失败则向调用方抛出错误。
    } while (activity !== this.activityDone)// 如果等待期间换成了另一个 Promise，就继续等新的。
    // do...while 至少执行一次。比较的是 Promise 对象本身：
    // 若等待 P1 时驱动器已经换成 P2，就再等 P2，避免只等到旧任务结束。
  }


  /**
   * 将消息加入指定队列，空闲时启动驱动器。
   * @param message 用户消息。
   * @param target 消息的消费边界。
   * @returns 无。
   */
  private send(message: Message, target: InboxTarget): void {
    if (target === 'next-turn') {
      this.inbox.nextTurn.push(message)
      // push 是 JavaScript 数组方法：把参数追加到末尾，返回新长度（这里未使用）。
      // 例如队列为 [A]，push(B) 返回 2，队列变成 [A, B]。
      // 此处不使用返回值，追加动作也可写为 this.inbox.nextTurn[this.inbox.nextTurn.length] = message。
    } else {
      this.inbox.nextStep.push(message)
      // 同样把 message 追加到补充队列；不混入等待下一轮的普通输入。
    }

    this.wakeDriver()
    // 本类 wakeDriver：无参数、无返回值；空闲时启动，运行中则沿用已有驱动器。
  }


  /**
   * 保证当前实例只有一个队列驱动器，并保存可供 whenIdle 等待的 Promise。
   * @param 无。
   * @returns 无；不会等待整轮对话完成。
   */
  private wakeDriver(): void {
    // 已有循环在处理这个 Agent，就让那个循环继续消费队列。
    if (this.status === 'running') return

    // 没有循环在运行，先占用运行状态，再启动。
    this.status = 'running'
    this.activityDone = this.kick()
    // 本类 kick：无参数，返回处理队列的 Promise<void>；这里保存它，供 whenIdle 等待。
  }


  /**
   * 领取并顺序执行队列中的轮次。
   * @param 无。
   * @returns 队列处理结束后完成。
   * @throws 对话失败时向外传递错误，finally 仍会恢复 idle 状态。
   */
  private async kick(): Promise<void> {
    try {
      while (
        this.inbox.nextTurn.length > 0 ||
        this.inbox.nextStep.length > 0
      ) {
        const messages = this.claim('next-turn')
        // 本类 claim：先取完补充输入，再取一条普通输入；例如补充 [S]、普通 [A, B] 得到 [S, A]。
        await this.turn(messages)
        // 本类 turn：传入本轮消息数组，等待最终回复字符串；此处只等待完成，回复已写入会话。
      }
    } finally {
      this.status = 'idle'
      // finally 无论正常退出还是异常退出都会执行；这里恢复状态，不吞掉错误。
    }
  }


  /**
   * 处理一轮对话：保存输入，反复请求模型并执行工具，直到可以结束本轮。
   * @param inputs 本轮已领取的用户消息；后续补充输入由 preStep 另行领取。
   * @returns 没有待执行工具且没有待处理补充输入时，最后一条助手回复的正文。
   */
  async turn(inputs: Message[]): Promise<string> {
    const agent = this
    // agent 和 this 指向同一个实例，便于把当前 Agent 放入插件事件与工具执行上下文。

    for (const message of inputs) {
      const payload = {
        agent,
        content: message.content,
      }

      // 插件处理用户输入
      await this.ctx.serial('agent/pre-message', payload)
      // 行为说明：serial 来自 Cordis，参数为事件名和共享 payload，返回 Promise。
      // 它按注册顺序等待监听器；有监听器返回中止值时提前结束，结果在这里未使用。

      agent.session.append({
        role: 'user',
        content: payload.content,
      })
      // 行为说明：append 来自 SessionService，传入一条 Message，无返回值。
      // 当前实现保存消息副本并触发 session/append；例如用户 A 会成为历史中的一条 user 消息。
    }


    let target: InboxTarget = 'next-turn'
    // 首步的输入已经写入会话；后续改成 next-step，才在 preStep 中领取新到的补充消息。
    while (true) {

      // 本类 preStep：传入本步边界和 Agent，返回系统提示、工具定义及插件处理后的历史。
      const prepared = await this.preStep(target, agent)
      
      // 本类 step：接收本步准备数据，返回完整助手消息；例如读文件的调用及结果会在返回前保存。
      const assistant = await this.step(prepared)
      

      // 没有工具调用时，先检查补充队列；有补充则继续请求模型，否则结束本轮。
      if (!assistant.tool_calls?.length) {
        // ?. 在 tool_calls 为 null/undefined 时得到 undefined，! 将其视为「没有工具」。
        // 普通写法：if (assistant.tool_calls == null || assistant.tool_calls.length === 0) { ... }

        // continue 只控制当前 turn 的 while；step 返回后，由这里决定是否处理补充输入。
        if (this.inbox.nextStep.length > 0) {
          target = 'next-step'
          continue
        }

        await this.ctx.serial('agent/turn-end', {
          agent,
          prompt: inputs[inputs.length - 1]?.content ?? '',
          assistant,
        })
        // Cordis serial：通知本轮结束并等待监听器；例如持久化插件可在回复返回前完成收尾。
        // prompt 只取本轮初始 inputs 的最后一条，不包含后续 steer 的消息。
        // ?.content 与 ?? '' 的普通写法：
        // const lastInput = inputs[inputs.length - 1]
        // let prompt: Message['content'] = ''
        // if (lastInput != null && lastInput.content != null) { prompt = lastInput.content }
        // ?? 仅在左侧为 null/undefined 时取默认值；例如 inputs=[] 时 prompt 为 ''。

        return assistant.content
      }

      // 本步工具已经执行并保存；下一次请求前消费补充输入，普通输入仍留给下一轮。
      target = 'next-step'
    }
  }


  /**
   * 在请求模型前，处理补充输入、刷新动态上下文，再让插件调整本步历史。
   * @param target next-step 时领取补充输入；next-turn 时输入已由 turn 保存。
   * @param agent 当前参与对话的 Agent。
   * @returns 系统提示、动态上下文、工具定义，以及 agent/pre-step 处理后的历史数组。
   */
  private async preStep(target: InboxTarget, agent: Agent): Promise<PreparedStep> {

    if (target === 'next-step') {

      // 只取补充队列；例如 nextStep=[S]、nextTurn=[B] 时，本步只消费 S，B 留给下一轮。
      const inputs = this.claim('next-step')
      
      for (const message of inputs) {
        const payload = {
          agent,
          content: message.content,
        }
        // 同首步输入一样，先等待 Cordis 消息预处理监听器修改 payload.content。
        await this.ctx.serial('agent/pre-message', payload)

        // 使用同一会话 append 保存处理后的补充消息，例如补充 S 成为下一次请求中的 user 消息。
        agent.session.append({
          role: 'user',
          content: payload.content,
        })
        
      }
    }

    // 行为说明：assemble 来自系统提示服务，无参数，返回 { system: string, context: string[] }。
    const prompt = this.ctx.systemPrompt.assemble()
    
    // 调用两个插件服务，取得本步的数据。
    // 行为说明：工具服务的 assemble 无参数，返回已注册工具的 ToolDefinition[]。
    // 例如注册了 read_file，结果含其名字、描述和参数结构，不包含 execute 函数。
    const assembly = {
      system: prompt.system,
      context: prompt.context,
      tools: this.ctx.agentTools.assemble(),
    }

    // 行为说明：会话的 setContextSnapshot 接收动态片段数组，无返回值。
    // 当前实现按位置比较新旧片段；例如 ['目录 A'] 变为 ['目录 B']，会追加含「目录 B」的 system 消息。
    // 必须先更新上下文再读历史，才能让本次请求包含这些新增消息。
    agent.session.setContextSnapshot(assembly.context)

    // 会话 getHistory 无参数，返回内部 Message[]；数组 slice 无参数，返回整个数组的浅拷贝。
    // 例如原历史为 [A, B]，memory 是另一个 [A, B] 数组；增删或替换 memory 的元素不改变原数组，修改 A 的属性仍会影响共享对象。
    // 拆开写法：const history = agent.session.getHistory(); const memory = history.slice()
    // slice() 也可展开为：const memory: Message[] = []; for (const message of history) { memory.push(message) }
    const payload = {
      agent,
      memory: agent.session.getHistory().slice()
    }

    // 行为说明：会话 setRequestHeader 接收首部 Message，无返回值；例如保存本步 system 提示供其他插件读取。
    const systems: Message = { role: 'system', content: assembly.system }
    agent.session.setRequestHeader(systems)
    
    // Cordis serial：等待本步预处理；例如压缩插件把 payload.memory 替换为较短的历史，返回时采用新数组。
    await this.ctx.serial('agent/pre-step', payload)
    
    return {
      assembly,
      memory: payload.memory
    }
  }

  /**
   * 执行一个模型步骤：发送本步请求、保存助手消息，并顺序执行和保存本次工具结果。
   * @param prepared preStep 组装的系统提示、工具定义和请求历史。
   * @returns 正文为字符串的完整助手消息，供 turn 判断继续或结束；不在这里结束整轮。
   * @throws 模型请求、工具参数解析或工具执行失败时，错误交给驱动器向外传递。
   */
  private async step(prepared: PreparedStep): Promise<Message & { content: string }> {
    // & 将类型要求合在一起：保留 Message 的字段，同时要求 content 为字符串而不是内容块数组。
    // async 返回 Promise；turn 中的 await this.step(prepared) 会等本次模型和全部工具处理完。
    const agent = this

    // 按「系统提示 → 会话历史」组装本次请求，不把系统首部重复追加进历史。
    const messages: Message[] = [
      {
        role: 'system',
        content: prepared.assembly.system,
      },
      ...prepared.memory
    ]
    // ... 把历史消息逐个放入数组；普通写法是先创建只含 system 的 messages，
    // 再执行 for (const message of prepared.memory) { messages.push(message) }。

    const assistant = await this.ctx.llm.chatStream(agent, messages, prepared.assembly.tools)
    // 行为说明：LlmService.chatStream 接收 Agent、请求消息及工具定义，返回完整助手消息。
    // 例如模型要求读文件时，返回值包含 tool_calls，正文可能为空。

    // 保存完整助手消息（包括工具调用与思考内容），使下一次请求能关联随后的工具结果。
    agent.session.append(assistant)

    // 没有工具时，本步直接完成；是否还有补充输入、能否结束整轮，统一由 turn 决定。
    if (!assistant.tool_calls?.length) return assistant

    // 按模型给出的顺序逐个等待工具完成，再将结果写入同一会话。
    for (const tool_call of assistant.tool_calls) {
      // 行为说明：execute 来自工具服务，按工具名执行解析后的参数，返回 Promise<Message>。
      // 第三个参数是宿主上下文；例如调用 T1 时携带会话 ID、Agent 和 callId='T1'，供工具使用。
      const resule = await this.ctx.agentTools.execute(
        tool_call.function.name,
        JSON.parse(tool_call.function.arguments),
        { id: agent.sessionId, agent: agent, callId: tool_call.id }
      )
      // 行为说明：JavaScript 的 JSON.parse 接收 JSON 字符串，返回解析值；非法 JSON 会抛错。
      // 例如 '{"path":"README.md"}' 得到 { path: 'README.md' }，然后作为工具参数传入。

      // 记录工具；例如调用 T1 的返回正文为 R，追加的 tool 消息就用 T1 关联这个结果。
      agent.session.append({
        role: 'tool',
        tool_call_id: tool_call.id,
        content: resule.content,
      })
    }

    return assistant
  }

    /**
   * 取走本步输入：始终清空补充队列，新轮次再额外取一条普通输入。
   * @param target next-turn 表示新轮次，next-step 表示当前轮继续。
   * @returns 已从队列移除的消息，补充输入在前、普通输入在后。
   */
  private claim(target: InboxTarget): Message[] {

    // 行为说明：splice 是 JavaScript 数组方法，从第一个参数指定的位置移除第二个参数指定的数量，返回被移除元素组成的数组。
    // 例如 [A, B].splice(0, 2) 返回 [A, B]，原数组变成 []。
    const messages = this.inbox.nextStep.splice(
      0,
      this.inbox.nextStep.length,
    )

    if (target === 'next-turn') {
      // 同一数组方法，这次只取队首一条；例如 [A, B] 返回 [A]，原队列留下 [B]。
      const nextTurn = this.inbox.nextTurn.splice(0, 1)
      
      messages.push(...nextTurn)

    }

    return messages
  }
}
