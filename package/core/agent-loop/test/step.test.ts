/**
 * 验证 turn/step 拆分后的对话边界：普通回复、工具往返、补充输入、排队和失败恢复。
 * 使用真实 Cordis 上下文、会话及工具服务，模型与工具正文由本地桩提供。
 * @author VelinX
 * @date 2026-11-12
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import type { Message } from 'llm'
import AgentLoopServiceImpl from '../src/index.ts'
import ToolsService from '../../tools/src/index.ts'
import SystemPromptService from '../../system-prompt/src/index.ts'
import SessionStoreService from '../../../session/session/src/index.ts'

// node:test 的 test 注册并运行测试，t.after 注册结束后的清理函数。
// node:assert/strict 的 equal/deepEqual 分别核对值和结构；rejects 核对 Promise 失败。
// 例如 equal(agent.status, 'idle') 在状态不同的时候抛出断言错误，使测试失败。

/**
 * 创建只在内存中运行的 Agent，并收集模型请求和本轮结束事件。
 * @param t 测试上下文，负责测试结束时释放 Cordis 插件。
 * @param respond 本地模型响应函数，参数和返回值遵循真实 chatStream 接口。
 * @returns 上下文、真实 Agent、各步模型请求副本及结束回复列表。
 */
function createFixture(t: TestContext, respond: Context['llm']['chatStream']) {
  // Context['llm']['chatStream'] 逐层取得已有接口中的方法类型，避免另写一份不一致的桩接口。
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  // Cordis 的 fiber.dispose 无参数，返回插件资源释放完成的 Promise。
  const sessions = new SessionStoreService(ctx)
  new ToolsService(ctx)
  new SystemPromptService(ctx)
  const requests: Message[][] = []
  const turns: Message[] = []

  ctx.reflect.provide('llm', {
    /** 本组测试只使用流式请求；误入普通请求时直接使测试失败。 */
    async chat(): Promise<Response> {
      throw new Error('测试不应调用普通模型接口')
    },
    /**
     * 保存请求快照，再转交本地模型桩。
     * @param agent 当前 Agent。
     * @param messages 当前步请求消息。
     * @param tools 当前步工具定义。
     * @returns 本地桩返回的完整助手消息。
     */
    async chatStream(agent, messages, tools) {
      requests.push(structuredClone(messages))
      // structuredClone 是 JavaScript 内置方法，返回独立副本，避免后续历史改变测试证据。
      // 例如请求 [用户消息] 被保存后，下一步追加工具结果不会改变这个已保存的请求。
      return respond(agent, messages, tools)
    },
  } satisfies Context['llm'])
  // satisfies 检查对象符合 LLM 接口；也可先声明 const llm: Context['llm'] = {...} 再注册。
  // Cordis reflect.provide 接收服务名与实例，无返回数据；此处提供 llm 本地桩。
  ctx.on('agent/turn-end', async (payload) => {
    turns.push(payload.assistant)
  })
  // Cordis on 注册事件监听器，返回移除函数；此处记录每轮结束时的助手回复。
  const loop = new AgentLoopServiceImpl(ctx)
  const agent = loop.create(sessions.create('step-test'), 'step-test', { think: 'low' })
  return { ctx: ctx, agent: agent, requests: requests, turns: turns }
}

test('preStep 返回 reject 时不进入模型步骤', { timeout: 5000 }, async (t) => {
  const fixture = createFixture(t, async () => {
    throw new Error('被拒绝的步骤不应请求模型')
  })
  fixture.ctx.on('agent/pre-step', async () => ({ kind: 'reject' }))

  fixture.agent.followup({ role: 'user', content: '拒绝本步' })
  await fixture.agent.whenIdle()

  assert.equal(fixture.requests.length, 0)
  assert.equal(fixture.turns.length, 0)
  assert.equal(fixture.agent.status, 'idle')
})

test('首步统一领取并预处理输入，每轮结束仍保留该轮的原始 prompt', { timeout: 5000 }, async (t) => {
  const fixture = createFixture(t, async () => ({ role: 'assistant', content: '完成' }))
  const prompts: Message['content'][] = []
  fixture.ctx.on('agent/pre-message', async (payload) => {
    payload.content = '处理后：' + payload.content
  })
  fixture.ctx.on('agent/turn-end', async (payload) => {
    prompts.push(payload.prompt)
  })

  // 首轮一起领取补充消息和第一条普通消息；第二条普通消息必须留给下一轮。
  fixture.agent.inbox.nextStep.push({ role: 'user', content: '补充' })
  fixture.agent.followup({ role: 'user', content: '第一轮' })
  fixture.agent.followup({ role: 'user', content: '第二轮' })
  await fixture.agent.whenIdle()

  assert.equal(fixture.requests.length, 2)
  assert.deepEqual(fixture.requests[0]!.slice(1), [
    { role: 'user', content: '处理后：补充' },
    { role: 'user', content: '处理后：第一轮' },
  ])
  assert.deepEqual(fixture.requests[1]!.slice(1), [
    { role: 'user', content: '处理后：补充' },
    { role: 'user', content: '处理后：第一轮' },
    { role: 'assistant', content: '完成' },
    { role: 'user', content: '处理后：第二轮' },
  ])
  assert.deepEqual(prompts, ['第一轮', '第二轮'])
})

test('普通回复和空工具列表都只触发一次本轮结束', { timeout: 5000 }, async (t) => {
  let calls = 0
  const fixture = createFixture(t, async () => {
    calls += 1
    if (calls === 1) return { role: 'assistant', content: '第一次回复' }
    return { role: 'assistant', content: '第二次回复', tool_calls: [] }
  })

  fixture.agent.followup({ role: 'user', content: '第一轮' })
  await fixture.agent.whenIdle()
  assert.equal(fixture.turns.length, 1)
  assert.equal(fixture.turns[0]?.content, '第一次回复')
  // 可选链 ?. 的普通写法：先判断 fixture.turns[0] 是否存在，再读取 content。

  fixture.agent.followup({ role: 'user', content: '第二轮' })
  await fixture.agent.whenIdle()
  assert.equal(fixture.requests.length, 2)
  assert.equal(fixture.turns.length, 2)
  assert.equal(fixture.turns[1]?.content, '第二次回复')
  assert.equal(fixture.agent.status, 'idle')
})

test('多个工具按顺序完成，结果携带调用 ID 并进入下一步模型请求', { timeout: 5000 }, async (t) => {
  let calls = 0
  const fixture = createFixture(t, async () => {
    calls += 1
    if (calls > 1) return { role: 'assistant', content: '读取完成' }
    return {
      role: 'assistant', content: '', reasoning_content: '先读取两项数据',
      tool_calls: [
        { id: 'call-1', type: 'function', function: { name: 'echo', arguments: '{"value":"一"}' } },
        { id: 'call-2', type: 'function', function: { name: 'echo', arguments: '{"value":"二"}' } },
      ],
    }
  })
  const order: string[] = []
  fixture.ctx.agentTools.append({
    definition: { type: 'function', function: { name: 'echo', description: '返回测试正文', parameters: {} } },
    /** 接收已解析的 value 和执行上下文，异步返回相应工具正文。 */
    async execute(args, exec) {
      const value = (args as { value: string }).value
      // as 只告诉 TypeScript 本测试固定参数的形状，不在运行时转换或校验数据。
      assert.equal(exec.agent, fixture.agent)
      assert.equal(exec.id, 'step-test')
      order.push(`开始${value}`)
      await Promise.resolve()
      // 等待一个已完成的 Promise 会让出本轮执行机会；若工具错误地并发，顺序断言就会失败。
      order.push(`结束${value}`)
      return { role: 'tool', content: `${exec.callId}:${value}` }
    },
  })

  fixture.agent.followup({ role: 'user', content: '读取两项' })
  await fixture.agent.whenIdle()
  assert.deepEqual(order, ['开始一', '结束一', '开始二', '结束二'])
  assert.equal(fixture.requests.length, 2)
  const historySent = fixture.requests[1]!.slice(1)
  // ! 告诉 TypeScript 前面的长度断言已保证该项存在；slice(1) 去掉请求首部的系统提示。
  assert.deepEqual(historySent, [
    { role: 'user', content: '读取两项' },
    {
      role: 'assistant', content: '', reasoning_content: '先读取两项数据',
      tool_calls: [
        { id: 'call-1', type: 'function', function: { name: 'echo', arguments: '{"value":"一"}' } },
        { id: 'call-2', type: 'function', function: { name: 'echo', arguments: '{"value":"二"}' } },
      ],
    },
    { role: 'tool', tool_call_id: 'call-1', content: 'call-1:一' },
    { role: 'tool', tool_call_id: 'call-2', content: 'call-2:二' },
  ])
  assert.equal(fixture.turns.length, 1)
})

test('模型等待期间的 steer 留在当前轮，首条普通回复不会提前结束', { timeout: 5000 }, async (t) => {
  const entered = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  // Promise.withResolvers 是 JavaScript 内置方法，无参数，返回 promise、resolve 和 reject。
  // 例如 await resume.promise 会等待，调用 resume.resolve() 后才继续；本测试据此精确插入补充消息。
  let calls = 0
  const fixture = createFixture(t, async () => {
    calls += 1
    if (calls === 1) {
      entered.resolve()
      await resume.promise
      return { role: 'assistant', content: '暂时回复' }
    }
    return { role: 'assistant', content: '补充后回复' }
  })

  fixture.agent.followup({ role: 'user', content: '原任务' })
  await entered.promise
  fixture.agent.steer({ role: 'user', content: '补充要求' })
  resume.resolve()
  await fixture.agent.whenIdle()

  assert.equal(fixture.requests.length, 2)
  assert.deepEqual(fixture.requests[1]!.slice(1), [
    { role: 'user', content: '原任务' },
    { role: 'assistant', content: '暂时回复' },
    { role: 'user', content: '补充要求' },
  ])
  assert.deepEqual(fixture.turns, [{ role: 'assistant', content: '补充后回复' }])
})

test('工具等待时接收 steer，followup 仍等到下一轮才进入请求', { timeout: 5000 }, async (t) => {
  const entered = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  let calls = 0
  const fixture = createFixture(t, async () => {
    calls += 1
    if (calls === 1) {
      return {
        role: 'assistant', content: '',
        tool_calls: [{ id: 'wait-1', type: 'function', function: { name: 'wait', arguments: '{}' } }],
      }
    }
    if (calls === 2) return { role: 'assistant', content: '当前轮完成' }
    return { role: 'assistant', content: '排队任务完成' }
  })
  fixture.ctx.agentTools.append({
    definition: { type: 'function', function: { name: 'wait', description: '等待测试放行', parameters: {} } },
    /** 无需工具参数；测试放行后返回固定正文，用于验证等待期间的消息边界。 */
    async execute() {
      entered.resolve()
      await resume.promise
      return { role: 'tool', content: '工具已完成' }
    },
  })

  fixture.agent.followup({ role: 'user', content: '原任务' })
  await entered.promise
  fixture.agent.steer({ role: 'user', content: '当前任务补充' })
  fixture.agent.followup({ role: 'user', content: '下一轮任务' })
  resume.resolve()
  await fixture.agent.whenIdle()

  assert.equal(fixture.requests.length, 3)
  assert.deepEqual(fixture.requests[1]!.slice(1), [
    { role: 'user', content: '原任务' },
    {
      role: 'assistant', content: '',
      tool_calls: [{ id: 'wait-1', type: 'function', function: { name: 'wait', arguments: '{}' } }],
    },
    { role: 'tool', tool_call_id: 'wait-1', content: '工具已完成' },
    { role: 'user', content: '当前任务补充' },
  ])
  const nextRequest = fixture.requests[2]!
  assert.deepEqual(nextRequest[nextRequest.length - 1], { role: 'user', content: '下一轮任务' })
  assert.deepEqual(fixture.turns, [
    { role: 'assistant', content: '当前轮完成' },
    { role: 'assistant', content: '排队任务完成' },
  ])
  assert.equal(fixture.agent.status, 'idle')
})

test('模型失败传给 whenIdle，驱动器仍恢复 idle', { timeout: 5000 }, async (t) => {
  const failure = new Error('模型失败')
  const fixture = createFixture(t, async () => { throw failure })
  fixture.agent.followup({ role: 'user', content: '触发模型失败' })
  await assert.rejects(fixture.agent.whenIdle(), (error) => error === failure)
  // rejects 等待指定 Promise 失败，并用回调核对抛出的正是原始错误，而非被吞掉或替换。
  assert.equal(fixture.agent.status, 'idle')
  assert.equal(fixture.turns.length, 0)
})

test('工具失败传给 whenIdle，驱动器仍恢复 idle', { timeout: 5000 }, async (t) => {
  const failure = new Error('工具失败')
  const fixture = createFixture(t, async () => ({
    role: 'assistant', content: '',
    tool_calls: [{ id: 'fail-1', type: 'function', function: { name: 'fail', arguments: '{}' } }],
  }))
  fixture.ctx.agentTools.append({
    definition: { type: 'function', function: { name: 'fail', description: '模拟失败', parameters: {} } },
    /** 无需参数和成功返回值，直接抛出固定错误以检查调用方是否收到原始错误。 */
    async execute() { throw failure },
  })
  fixture.agent.followup({ role: 'user', content: '触发工具失败' })
  await assert.rejects(fixture.agent.whenIdle(), (error) => error === failure)
  assert.equal(fixture.agent.status, 'idle')
  assert.equal(fixture.requests.length, 1)
  assert.equal(fixture.turns.length, 0)
})
