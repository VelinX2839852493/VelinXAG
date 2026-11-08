/**
 * 验证独立读图工具的图片回传、只读策略，以及无效路径和内容的可恢复错误。
 * 使用真实本地文件和附件服务，沙箱以本地桩替代，不调用外部模型接口。
 * @author VelinX
 * @date 2026-11-07
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import type { SandboxPolicy } from '../../../sandbox/sandbox/src/type.ts'
import type { Agent } from '../../../core/agent/src/type.ts'
import ToolsService from '../../../core/tools/src/index.ts'
import SessionStoreService from '../../../session/session/src/index.ts'
import AttachmentService from '../../attachment/src/index.ts'
import toolImage from '../src/index.ts'

// 固定的 2×2 合成图片，不依赖用户截图或额外的测试图片文件。
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWOQcGj4D8IMMAYAPGQHXQA67J4AAAAASUVORK5CYII=', 'base64')

/**
 * 创建独立图片工具场景，并记录每次读取采用的沙箱策略。
 * @param t 测试上下文，负责释放插件和清理本测试创建的临时目录。
 * @returns 工具上下文、工作目录、当前 Agent 和沙箱策略记录。
 */
async function createFixture(t: TestContext) {
    const workspaceRoot = await mkdtemp(join(tmpdir(), 'velinx-tool-image-'))
    const ctx = new Context()
    /**
     * 释放测试插件及临时工作目录。
     * @returns 清理完成的 Promise，无入参。
     */
    async function cleanup(): Promise<void> {
        await ctx.fiber.dispose()
        await rm(workspaceRoot, { recursive: true, force: true })
    }
    t.after(cleanup)
    new ToolsService(ctx)
    new AttachmentService(ctx)
    const sessions = new SessionStoreService(ctx)
    const policies: SandboxPolicy[] = []
    ctx.reflect.provide('sandbox', {
        /**
         * 记录读取策略，测试中直接运行传入的 Node 命令。
         * @param argv 待执行的进程参数。
         * @param policy 工具要求的只读策略。
         * @returns 原始参数副本；此桩不实施操作系统沙箱。
         */
        confine(argv: readonly string[], policy: SandboxPolicy): string[] {
            policies.push(policy)
            const copy: string[] = []
            for (const value of argv) copy.push(value)
            return copy
        },
    })
    await ctx.plugin(toolImage, { workspaceRoot: workspaceRoot })
    const agent: Agent = {
        session: sessions.create('tool-image-test'),
        status: 'idle',
        think: 'low',
        sessionId: 'tool-image-test',
    }
    return { ctx: ctx, workspaceRoot: workspaceRoot, agent: agent, policies: policies }
}

/**
 * 验证工具只注册读图，结果在请求前变为图片数据，历史引用不被改写。
 * @param t 测试上下文。
 * @returns 成功断言和图片转换完成的 Promise。
 */
test('独立注册 read_image，并通过现有附件回调将截图交给模型请求', async function (t) {
    const fixture = await createFixture(t)
    const imagePath = join(fixture.workspaceRoot, 'shot.png')
    await writeFile(imagePath, PNG)
    const tools = fixture.ctx.agentTools.assemble()
    assert.equal(tools.length, 1)
    assert.equal(tools[0]!.function.name, 'read_image')

    const result = await fixture.ctx.agentTools.execute('read_image', { file_path: 'shot.png' })
    assert.equal(result.role, 'tool')
    assert.ok(Array.isArray(result.content), String(result.content))
    const image = result.content[1]!
    assert.equal(image.type, 'image_url')
    if (image.type !== 'image_url') throw new Error('缺少图片内容块')
    const ref = image.image_url.url
    assert.match(ref, /data[\\/]attachments[\\/]/)
    assert.equal(fixture.policies.length, 1)
    assert.deepEqual(fixture.policies[0], { mode: 'read-only', workspaceRoot: fixture.workspaceRoot })

    const payload = { agent: fixture.agent, memory: [result] }
    await fixture.ctx.serial('agent/pre-step', payload)
    const prepared = payload.memory[0]!.content
    assert.ok(Array.isArray(prepared))
    const requestImage = prepared[1]!
    assert.equal(requestImage.type, 'image_url')
    if (requestImage.type !== 'image_url') throw new Error('请求未保留图片内容块')
    assert.match(requestImage.image_url.url, /^data:image\/(webp|jpeg);base64,/)
    assert.equal(image.image_url.url, ref)
})

/**
 * 验证无效输入在工具边界返回错误，不启动文件读取。
 * @param t 测试上下文。
 * @returns 所有参数拒绝断言完成的 Promise。
 */
test('空路径和不支持的文件格式返回错误文字', async function (t) {
    const fixture = await createFixture(t)
    for (const filePath of ['', '   ', 'notes.txt']) {
        const result = await fixture.ctx.agentTools.execute('read_image', { file_path: filePath })
        assert.equal(typeof result.content, 'string')
        assert.match(String(result.content), /^Error:/)
    }
    assert.equal(fixture.policies.length, 0)
})

/**
 * 验证真实文件读取和解码失败会返回可恢复的工具结果。
 * @param t 测试上下文。
 * @returns 文件错误和图片解码错误断言完成的 Promise。
 */
test('不存在的文件和伪装为 PNG 的文本不会返回图片', async function (t) {
    const fixture = await createFixture(t)
    await writeFile(join(fixture.workspaceRoot, 'invalid.png'), 'this is not an image')
    for (const filePath of ['missing.png', 'invalid.png']) {
        const result = await fixture.ctx.agentTools.execute('read_image', { file_path: filePath })
        assert.equal(typeof result.content, 'string')
        assert.match(String(result.content), /^Error:/)
    }
})
