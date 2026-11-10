/**
 * 使用内存文件桩及真实技能服务、工具和 agent-loop，验证摘要注入与正文按需进入历史。
 * 同时验证空目录、参数错误、未知技能、读取失败及无效 frontmatter。
 * @author VelinX
 * @date 2026-11-09
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { PathLike } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import SkillServiceImpl from '../../skill/src/index.ts'
import toolSkill from '../src/index.ts'
import ToolsService from '../../../core/tools/src/index.ts'
import SystemPromptService from '../../../core/system-prompt/src/index.ts'
import AgentLoopService from '../../../core/agent-loop/src/index.ts'
import SessionService from '../../../session/session/src/index.ts'
import type { Agent } from '../../../core/agent/src/type.ts'

const ROOT = String.raw`C:\Users\28398\.codex\skills`
const REVIEW = '---\nname: code-review\ndescription: 审查代码缺陷\n---\n\n先检查改动，再报告问题。'

/**
 * 用可更新文件映射替代磁盘 I/O，保持生产目录和插件加载方式不变。
 * @param t 负责恢复文件桩、释放 Cordis 的测试上下文。
 * @param files 子目录名称到 SKILL.md 原文的映射。
 * @returns 提供提示词与工具注册服务的上下文及可修改文件表。
 */
function createFixture(t: TestContext, files: Record<string, string>) {
    const contents = new Map<string, string>()
    for (const [name, content] of Object.entries(files)) {
        contents.set(join(ROOT, name, 'SKILL.md'), content)
    }
    t.mock.method(fs, 'readdirSync', () => Object.keys(files).map(name => ({
        name: name,
        isDirectory: () => true,
    })))
    t.mock.method(fs, 'existsSync', (path: PathLike) => contents.has(String(path)))
    t.mock.method(fs, 'readFileSync', (path: PathLike) => contents.get(String(path)))
    t.mock.method(fs.promises, 'readFile', async (path: PathLike) => {
        const content = contents.get(String(path))
        if (content === undefined) throw new Error('ENOENT: skill file removed')
        return content
    })
    const ctx = new Context()
    t.after(() => ctx.fiber.dispose())
    new ToolsService(ctx)
    new SystemPromptService(ctx)
    return { ctx: ctx, contents: contents }
}

test('真实插件注入摘要，模型调用技能后正文进入下一步请求及历史', async (t) => {
    const fixture = createFixture(t, { review: REVIEW })
    const ctx = fixture.ctx
    await ctx.plugin(SkillServiceImpl)
    await ctx.plugin(toolSkill)
    const sessions = new SessionService(ctx)
    const agent: Agent = {
        session: sessions.create('skill-test'),
        status: 'idle', think: 'low', sessionId: 'skill-test',
    }
    let step = 0
    const llm: Context['llm'] = {
        /** 不使用非流式接口；调用意味着测试路径不符合预期。 */
        async chat() {
            throw new Error('unexpected non-stream request')
        },
        /** 检查每步请求，并在首步请求 skill 工具。 */
        async chatStream(_agent, messages, tools) {
            assert.match(messages[0]!.content as string, /code-review：审查代码缺陷/)
            assert.ok(tools.some(tool => tool.function.name === 'skill'))
            step += 1
            if (step === 1) {
                assert.ok(!JSON.stringify(messages).includes('先检查改动，再报告问题。'))
                return {
                    role: 'assistant', content: '',
                    tool_calls: [{
                        id: 'load-review', type: 'function',
                        function: { name: 'skill', arguments: '{"name":"code-review"}' },
                    }],
                }
            }
            const result = messages.find(message => message.role === 'tool')
            assert.equal(result?.tool_call_id, 'load-review')
            assert.match(result?.content as string, /先检查改动，再报告问题。/)
            assert.ok((result?.content as string).includes(join(ROOT, 'review')))
            return { role: 'assistant', content: 'review done' }
        },
    }
    ctx.reflect.provide('llm', llm)
    const loop = new AgentLoopService(ctx)
    assert.equal(await loop.chat(agent, '请审查代码'), 'review done')
    assert.equal(step, 2)
    assert.ok(agent.session.getHistory().some(message => message.tool_call_id === 'load-review'))
})

test('正文每次读取最新内容，未知名称和无效参数返回工具错误', async (t) => {
    const fixture = createFixture(t, { review: REVIEW })
    new SkillServiceImpl(fixture.ctx)
    await fixture.ctx.plugin(toolSkill)
    fixture.contents.set(join(ROOT, 'review', 'SKILL.md'), REVIEW.replace('先检查改动，再报告问题。', '更新后的步骤'))
    const result = await fixture.ctx.agentTools.execute('skill', { name: 'code-review' })
    assert.match(result.content as string, /更新后的步骤/)
    assert.ok(!(result.content as string).includes('---'))
    for (const args of [null, {}, { name: '' }, { name: 12 }]) {
        const invalid = await fixture.ctx.agentTools.execute('skill', args)
        assert.match(invalid.content as string, /Error: name/)
    }
    const unknown = await fixture.ctx.agentTools.execute('skill', { name: '../outside' })
    assert.match(unknown.content as string, /Error: 未找到技能/)
    fixture.contents.clear()
    const missing = await fixture.ctx.agentTools.execute('skill', { name: 'code-review' })
    assert.match(missing.content as string, /Error: 无法加载技能/)
})

test('空技能目录仍注册工具，系统提示词保持为空', async (t) => {
    const fixture = createFixture(t, {})
    new SkillServiceImpl(fixture.ctx)
    await fixture.ctx.plugin(toolSkill)
    assert.deepEqual(fixture.ctx.skills.list(), [])
    assert.equal(fixture.ctx.systemPrompt.assemble().system, '')
    assert.ok(fixture.ctx.agentTools.assemble().some(tool => tool.function.name === 'skill'))
})

test('无效技能元数据和重复名称在初始化时失败', async (t) => {
    const cases = [
        { files: { review: '没有 frontmatter' }, error: /缺少 YAML frontmatter/ },
        { files: { review: '---\nname: Invalid_Name\ndescription: test\n---\nbody' }, error: /需要有效的 name 和 description/ },
        { files: { review: '---\nname: code-review\n---\nbody' }, error: /需要有效的 name 和 description/ },
        { files: { first: REVIEW, second: REVIEW }, error: /技能名称重复/ },
    ]
    for (const item of cases) {
        await t.test(item.error.source, (child) => {
            const fixture = createFixture(child, item.files)
            assert.throws(() => new SkillServiceImpl(fixture.ctx), item.error)
        })
    }
})
