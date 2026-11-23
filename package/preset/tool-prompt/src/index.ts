/**
 * 从环境变量读取工具操作规则，未配置时使用内置规则，并注册到系统提示词。
 * @author VelinX
 * @date 2026-11-20
 */
import { Context, Service } from '@deepseek-ai/cordis'
import type {} from 'system-prompt'

const DEFAULT_TOOL_PROMPT = `## 工具操作规则

1. 按目标选工具。先确定这一步需要什么结果，再根据工具声明的输入、输出和副作用选择工具。区分获取信息、生成产物、实际执行和验证效果。
2. 按证据排查。根据返回结果区分输入不适用、执行环境受限、权限不足和目标操作失败。原因不明时，先做能区分这些情况的最小检查。重试应修正已知问题或验证一个新的判断。
3. 针对实际操作申请权限。默认使用现有权限。必要操作确实受权限阻止时，通过工具提供的审批机制申请执行实际需要的最小操作，说明已观察到的限制、操作目标和影响范围。根据审批结果决定下一步。
4. 按用户目标验收。结合工具输出和实际状态判断完成情况。退出码或工具调用成功只证明对应步骤。区分成功、部分完成、回退和未验证，说明缺少的证据。`

export default class ToolPrompt extends Service {
    static inject = ['systemPrompt']

    /**
     * 注册工具操作提示词段落。
     * @param ctx 提供 systemPrompt 服务的 Cordis 上下文。
     */
    constructor(ctx: Context) {
        super(ctx, 'toolPrompt')
        ctx.systemPrompt.appendSections(process.env.ToolPrompt?.trim() || DEFAULT_TOOL_PROMPT)
    }
}
