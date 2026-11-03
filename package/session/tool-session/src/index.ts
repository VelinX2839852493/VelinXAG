import { Context, Service } from '@deepseek-ai/cordis'
import type {} from 'agent-tools'
import type { Message } from 'llm'
import { createReadStream } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import type { HistoryMatch } from './type.ts'

/** 注册当前会话历史的关键词及行范围检索工具。 */
export default class ToolSessionService extends Service {
    static inject = ['agentTools']

    /** 将历史检索工具注册到模型工具列表。 */
    constructor(ctx: Context) {
        super(ctx, 'toolSession')

        ctx.agentTools.append({
            definition: {
                type: 'function',
                function: {
                    name: 'search_session_history',
                    description: '检索记忆完整对话，包括总结前的原始消息。支持关键词或行范围，也可组合使用。关键词按字面匹配，忽略英文大小写；行号从 1 开始，包含起止行。按文件顺序返回结果，默认最多 20 条。',
                    parameters: {
                        type: 'object',
                        properties: {
                            keyword: { type: 'string', description: '非空关键词' },
                            start_line: { type: 'integer', minimum: 1, description: '起始行号，包含该行' },
                            end_line: { type: 'integer', minimum: 1, description: '结束行号，包含该行' },
                            limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
                        },
                        anyOf: [
                            { required: ['keyword'] },
                            { required: ['start_line', 'end_line'] },
                        ],
                        additionalProperties: false,
                    },
                },
            },

            /** 从执行上下文取得会话 ID，逐行读取历史并返回匹配消息。 */
            async execute(args, exec) {
                try {
                    if (!exec.id?.trim() || exec.id === '.' || exec.id === '..') {
                        throw new Error('缺少有效的当前会话 ID')
                    }
                    if (!args || typeof args !== 'object' || Array.isArray(args)) {
                        throw new Error('参数必须是对象')
                    }
                    const values = args as Record<string, unknown>
                    if (Object.keys(values).some(key => !['keyword', 'start_line', 'end_line', 'limit'].includes(key))) {
                        throw new Error('仅支持 keyword、start_line、end_line、limit 参数')
                    }
                    const { keyword, start_line, end_line, limit = 20 } = values
                    if (keyword !== undefined && (typeof keyword !== 'string' || !keyword.trim())) {
                        throw new Error('keyword 必须是非空字符串')
                    }
                    if (keyword === undefined && (start_line === undefined || end_line === undefined)) {
                        throw new Error('请提供 keyword 或完整的 start_line、end_line 范围')
                    }
                    const start = start_line ?? 1
                    const end = end_line ?? Infinity
                    if (typeof start !== 'number' || !Number.isSafeInteger(start) || start < 1
                        || typeof end !== 'number' || (end_line !== undefined && !Number.isSafeInteger(end)) || end < start) {
                        throw new Error('行号必须是从 1 开始的整数，且 end_line 不小于 start_line')
                    }
                    if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 100) {
                        throw new Error('limit 必须是 1 到 100 的整数')
                    }

                    const filepath = resolve('data/sessions', encodeURIComponent(exec.id), 'history.jsonl')
                    const stream = createReadStream(filepath, { encoding: 'utf8' })
                    const lines = createInterface({ input: stream, crlfDelay: Infinity })
                    const matches: HistoryMatch[] = []
                    const query = keyword?.trim().toLowerCase()
                    let lineNumber = 0
                    try {
                        for await (const line of lines) {
                            lineNumber++
                            if (lineNumber > end) break
                            if (lineNumber < start || !line.trim()) continue
                            const message = JSON.parse(line) as Message
                            const text = typeof message.content === 'string'
                                ? message.content
                                : message.content.filter(part => part.type === 'text').map(part => part.text).join('\n')
                            if (query === undefined || text.toLowerCase().includes(query)) {
                                matches.push({ line: lineNumber, message })
                                if (matches.length >= limit) break
                            }
                        }
                    } catch (error) {
                        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
                    } finally {
                        lines.close()
                        stream.destroy()
                    }

                    return { role: 'tool', content: JSON.stringify({ matches }) }
                } catch (error) {
                    return {
                        role: 'tool',
                        content: JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
                    }
                }
            },
        })
    }
}
