/**
 * 通过真实终端工具、审批插件及对话循环验证权限升级边界。
 * 模型和进程启动使用本地桩，检查普通调用不审批、升级仅单次生效及失败拒绝。
 * @author VelinX
 * @date 2026-11-06
 */
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from 'agent'
import type { Message } from 'llm'
import approval from '../src/index.ts'
import AgentLoopServiceImpl from '../../../core/agent-loop/src/index.ts'
import ToolsService from '../../../core/tools/src/index.ts'
import SystemPromptServiceImpl from '../../../core/system-prompt/src/index.ts'
import SessionStoreServiceImpl from '../../../session/session/src/index.ts'
import SandboxServiceImpl from '../../../sandbox/sandbox/src/index.ts'
import { applyPwshTool } from '../../../shell/tool-pwsh/src/execute.ts'
import type { PwshArgs } from '../../../shell/tool-pwsh/src/type.ts'

const escalation: PwshArgs = {
  command: 'Write-Output hello',
  sandbox_permissions: 'danger-full-access',
  justification: '用户明确允许本次命令使用工作区外资源',
}

/**
 * 创建完整工具调用场景，拦截进程启动并记录审批请求。
 * @param t 测试上下文，负责自动恢复进程桩和释放插件。
 * @param calls 模型逐步提出的 PowerShell 调用。
 * @param verdict 审批响应文本或模拟的网络异常。
 * @param loadApproval 是否加载审批插件，用于检查没有监听器的行为。
 * @returns 循环、Agent、启动记录和审批记录。
 */
async function createFixture(
  t: TestContext,
  calls: PwshArgs[],
  verdict: string | Error = '{"allowed":true,"reason":"已获用户授权"}',
  loadApproval = true,
) {
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  const spawns: { file: string; args: readonly string[] }[] = []
  t.mock.method(childProcess, 'spawnSync', (file: string, args: readonly string[]) => {
    spawns.push({ file: file, args: args })
    return { pid: 1, output: [], signal: null, status: 0, stdout: 'hello', stderr: '' }
  })
  const sessions = new SessionStoreServiceImpl(ctx)
  new ToolsService(ctx)
  new SystemPromptServiceImpl(ctx)
  new SandboxServiceImpl(ctx)
  const workspace = process.cwd()
  applyPwshTool(ctx, workspace)
  const reviews: Message[][] = []
  let step = 0

  const llm: Context['llm'] = {
    async chat(_agent, messages, tools) {
      reviews.push(messages)
      assert.deepEqual(tools, [])
      if (verdict instanceof Error) throw verdict
      return new Response(JSON.stringify({ choices: [{ message: { content: verdict } }] }))
    },
    async chatStream() {
      const args = calls[step]
      step += 1
      if (args === undefined) return { role: 'assistant', content: 'done' }
      return {
        role: 'assistant', content: '',
        tool_calls: [{
          id: `call-${step}`, type: 'function',
          function: { name: 'pwsh', arguments: JSON.stringify(args) },
        }],
      }
    },
  }
  ctx.reflect.provide('llm', llm)

  if (loadApproval) await ctx.plugin(approval)
  const loop = new AgentLoopServiceImpl(ctx)
  const agent: Agent = {
    session: sessions.create('escalation-test'),
    status: 'idle', think: 'low', sessionId: 'escalation-test',
  }
  return { ctx: ctx, loop: loop, agent: agent, spawns: spawns, reviews: reviews, workspace: workspace }
}

test('普通调用与显式当前模式都不请求审批，并使用真实沙箱启动参数', async (t) => {
  const fixture = await createFixture(t, [
    { command: 'Write-Output hello' },
    { command: 'Write-Output hello', sandbox_permissions: 'workspace-write' },
  ])

  await fixture.loop.chat(fixture.agent, '运行普通命令')

  assert.equal(fixture.reviews.length, 0)
  assert.equal(fixture.spawns.length, 2)
  for (const call of fixture.spawns) {
    assert.equal(call.file, process.execPath)
    assert.ok(call.args.includes('workspace-write'))
    assert.ok(call.args.includes(fixture.workspace))
  }
})

test('明确申请升级时才审批，批准后仅当前命令使用原始 PowerShell 启动参数', async (t) => {
  const fixture = await createFixture(t, [escalation, { command: 'Write-Output normal' }])

  await fixture.loop.chat(fixture.agent, '允许本次命令使用工作区外资源')

  assert.equal(fixture.reviews.length, 1)
  assert.equal(fixture.spawns.length, 2)
  assert.match(fixture.spawns[0]!.file, /powershell\.exe$/i)
  assert.equal(fixture.spawns[1]!.file, process.execPath)
  const review = JSON.parse(fixture.reviews[0]![1]!.content as string)
  assert.equal(review.request.command, escalation.command)
  assert.equal(review.request.callId, 'call-1')
  assert.equal(review.request.workspaceRoot, fixture.workspace)
  assert.equal(review.request.requestedMode, 'danger-full-access')
  assert.equal(review.history[0].role, 'user')
})

test('重复升级仍逐次申请，不保留上一次批准', async (t) => {
  const fixture = await createFixture(t, [escalation, escalation])
  await fixture.loop.chat(fixture.agent, '执行已授权命令')
  assert.equal(fixture.reviews.length, 2)
  assert.equal(fixture.spawns.length, 2)
})

test('审批拒绝时不启动进程，拒绝原因进入对应工具结果', async (t) => {
  const fixture = await createFixture(t, [escalation], '{"allowed":false,"reason":"用户未授权"}')
  await fixture.loop.chat(fixture.agent, 'hello')
  assert.equal(fixture.spawns.length, 0)
  assert.equal(fixture.reviews.length, 1)
  const result = fixture.agent.session.getHistory()[2]!
  assert.equal(result.tool_call_id, 'call-1')
  assert.match(result.content as string, /用户未授权/)
  assert.equal(fixture.agent.status, 'idle')
})

test('没有注册审批器时升级默认拒绝，普通调用仍可以执行', async (t) => {
  const fixture = await createFixture(t, [escalation, { command: 'Write-Output normal' }], '', false)
  await fixture.loop.chat(fixture.agent, 'hello')
  assert.equal(fixture.reviews.length, 0)
  assert.equal(fixture.spawns.length, 1)
  assert.equal(fixture.spawns[0]!.file, process.execPath)
  assert.match(fixture.agent.session.getHistory()[2]!.content as string, /未注册审批器或未获批准/)
})

test('缺少申请理由时不审批、不启动进程', async (t) => {
  const fixture = await createFixture(t, [{
    command: escalation.command, sandbox_permissions: 'danger-full-access',
  }])
  await fixture.loop.chat(fixture.agent, 'hello')
  assert.equal(fixture.reviews.length, 0)
  assert.equal(fixture.spawns.length, 0)
})

for (const verdict of [
  '不是 JSON',
  '{"allowed":"true","reason":"错误类型"}',
  '{"allowed":true}',
  new Error('模型网络错误'),
]) {
  test(`审批失败不启动命令：${String(verdict)}`, async (t) => {
    const fixture = await createFixture(t, [escalation], verdict)
    await fixture.loop.chat(fixture.agent, 'hello')
    assert.equal(fixture.spawns.length, 0)
    assert.match(fixture.agent.session.getHistory()[2]!.content as string, /审批请求失败或返回格式无效/)
  })
}

test('绕过循环直接请求升级而没有 Agent 上下文时拒绝', async (t) => {
  const fixture = await createFixture(t, [])
  const result = await fixture.ctx.agentTools.execute('pwsh', escalation)
  assert.equal(fixture.spawns.length, 0)
  assert.equal(fixture.reviews.length, 0)
  assert.match(result.content as string, /缺少当前 Agent 或工具调用 ID/)
})
