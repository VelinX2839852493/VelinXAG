/**
 * 将技能摘要注入系统提示词，注册 skill 工具按名称加载正文并返回资源目录。
 * 依赖 skill 服务提供目录和正文，工具结果由现有 agent-loop 保存到历史。
 * @author VelinX
 * @date 2026-11-09
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from 'agent-tools'
import type {} from 'skill'
import type {} from 'system-prompt'

/**
 * 注入技能目录并注册模型可调用的加载工具。
 * @param ctx 提供 skills、agentTools 和 systemPrompt 的上下文。
 * @returns 无返回值。
 */
function apply(ctx: Context): void {
    let catalog = ''
    for (const skill of ctx.skills.list()) {
        catalog += `- ${skill.name}：${skill.description}\n`
    }
    if (catalog !== '') {
        ctx.systemPrompt.appendSections(
            '可用技能（仅名称和摘要）：\n' + catalog
            + '当用户指定技能，或任务符合技能描述时，先调用 skill 工具加载完整指令，再按指令执行。',
        )
    }

    ctx.agentTools.append({
        definition: {
            type: 'function',
            function: {
                name: 'skill',
                description: '按可用技能目录中的准确名称加载完整指令；执行匹配技能的任务前先调用此工具。',
                parameters: {
                    type: 'object',
                    properties: {
                        name: { type: 'string', description: '技能目录中的准确名称' },
                    },
                    required: ['name'],
                    additionalProperties: false,
                },
            },
        },

        /**
         * 校验工具参数并加载技能，读取错误在工具边界转换为可见结果。
         * @param args 模型提供的技能名称对象。
         * @returns 技能正文与资源目录，或工具错误文字。
         */
        async execute(args) {
            const name = (args as { name?: unknown } | null)?.name
            // 等价展开：args 为空时 name 为 undefined，否则读取 args.name。
            if (typeof name !== 'string' || name.trim() === '') {
                return { role: 'tool', content: 'Error: name 必须是非空技能名称' }
            }
            try {
                const skill = await ctx.skills.get(name)
                let content = `Error: 未找到技能：${name}`
                if (skill !== undefined) {
                    content = `技能：${skill.name}\n资源目录：${skill.directory}\n`
                        + `相对资源路径以该目录为基准，按需读取引用的资源。\n\n${skill.content}`
                }
                return {
                    role: 'tool',
                    content: content,
                }
            } catch (error) {
                return { role: 'tool', content: `Error: 无法加载技能 ${name}：${String(error)}` }
            }
        },
    })
}

export default { inject: ['skills', 'agentTools', 'systemPrompt'], apply: apply }
