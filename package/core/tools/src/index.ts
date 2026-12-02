/**
 * 注册和执行模型工具，按名称分发参数和当前会话上下文。
 * @author VelinX
 * @date 2026-12-02
 */
import { Context, Service } from '@deepseek-ai/cordis'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type {
    AgentTool,
    ToolDefinition,
    ToolRunContext,
    agentToolService,
} from './type.ts'
import type { Message } from 'llm'

export type {
    ToolDefinition,
    ToolRunContext,
} from './type.ts'

/** 单次工具输出允许直接进入上下文的最大字符数。 */
const MAX_TOOL_RESULT_CHARS = 20_000
/** 触发预算裁剪后在上下文消息中保留的开头预览字符数。 */
const TOOL_RESULT_PREVIEW_CHARS = 8_000


declare module '@deepseek-ai/cordis' {
    /** 为 Cordis 上下文补充对话编排接口。 */
    interface Context {
        agentTools: agentToolService
    }
}

/** 模型工具注册、定义组装与输出预算控制服务的实现。 */
export default class agentToolServiceImpl extends Service implements agentToolService {

    // 按工具名称保存已注册的完整工具对象。
    private tools = new Map<string, AgentTool>()

    /**
     * 创建工具服务，并注册到当前上下文。
     * @param ctx Cordis 提供的插件上下文。
     * @returns 当前工具服务实例。
     */
    constructor(ctx: Context) {
        super(ctx, 'agentTools')
    }

    /**
     * 注册单个模型工具，同名工具按最新定义覆盖。
     * @param tool 包含工具定义与执行函数的完整工具对象。
     * @returns 无返回值。
     */
    append(tool: AgentTool): void {
        const name = tool.definition.function.name
        this.tools.set(name, tool)
    }

    /**
     * 组装当前已注册的全部工具定义，供模型请求使用。
     * @returns 不含执行函数的工具定义列表。
     */
    assemble(): ToolDefinition[] {
        return [...this.tools.values()].map(tool => tool.definition)
    }

    /**
     * 按名称执行工具；若单次文本结果超出预算，则将完整输出存入当前会话目录并在上下文中保留预览与路径。
     * @param name 已注册的工具名称。
     * @param args 模型提供的工具参数。
     * @param exec 当前会话及调用 ID。
     * @returns 工具完成后的消息（超长时为裁剪预览消息）；异常继续抛出。
     */
    async execute(name: string, args: unknown, exec: ToolRunContext = {}): Promise<Message> {
        // 按名称查找已注册的工具，未找到时直接抛出异常交由上层处理。
        const tool = this.tools.get(name)
        if (!tool) {
            throw new Error(`Tool not found: ${name}`)
        }
        // 执行具体工具拿到原始返回消息。
        const result = await tool.execute(args, exec)
        // 在工具出口统一执行单次输出长度预算检查与超长归档。
        return this.applyResultBudget(name, result, exec)
    }

    /**
     * 检查工具输出长度，超出预算时将完整结果写入对应会话文件夹（data/sessions/<sessionId>/tool-results）并返回截断预览。
     * @param name 工具名称。
     * @param result 工具原始返回消息。
     * @param exec 当前执行上下文，提供会话 ID 与调用 ID 用于归档到对应会话目录。
     * @returns 未超限时返回原消息，超限时返回包含预览与文件位置的替换消息。
     */
    private async applyResultBudget(name: string, result: Message, exec: ToolRunContext): Promise<Message> {
        // 非纯文本内容（如多模态块）或长度未超过预算阈值时，直接原样放行，不产生文件 I/O。
        if (typeof result.content !== 'string' || result.content.length <= MAX_TOOL_RESULT_CHARS) {
            return result
        }

        // 读取并去除会话 ID 首尾空白；脱离会话直接调用时可能为空。
        const rawSessionId = exec.id?.trim()
        // 过滤 '.' 与 '..' 防止目录穿越，并对特殊字符编码以保证 Windows 目录名合法。
        const safeSession = rawSessionId && rawSessionId !== '.' && rawSessionId !== '..'
            ? encodeURIComponent(rawSessionId)
            : 'default'
        // 对工具调用 ID 进行文件名安全编码；缺少调用 ID 时回退为当前毫秒时间戳。
        const safeCallId = encodeURIComponent(exec.callId?.trim() || String(Date.now()))

        // 定位到对应会话目录下的 tool-results 子目录，使拆出的大输出随会话目录集中存放。
        const directory = resolve('data/sessions', safeSession, 'tool-results')
        // 递归确保归档目录存在，目录已存在时不会报错。
        await mkdir(directory, { recursive: true })
        // 以当前工具调用 ID 命名归档文本文件，避免同会话多次调用互相覆盖。
        const filepath = resolve(directory, `${safeCallId}.txt`)
        // 将未经截断的完整原始输出以 UTF-8 编码写入磁盘。
        await writeFile(filepath, result.content, 'utf8')

        // 截取开头固定长度作为上下文预览，保留最前面的关键输出。
        const preview = result.content.slice(0, TOOL_RESULT_PREVIEW_CHARS)
        // 返回浅拷贝的新消息对象，保留原有 role 等字段，在预览末尾附上总长度与完整文件路径索引。
        return {
            ...result,
            content: `${preview}\n\n[工具 ${name} 输出共 ${result.content.length} 字符，超出单次预算已截断；完整内容已保存至 ${filepath}]`,
        }
    }

}
