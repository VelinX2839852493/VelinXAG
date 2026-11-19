/**
 * 通过 npx 启动 Playwright MCP，将服务端声明的工具注册到 Agent，并随插件关闭连接。
 * @author VelinX
 * @date 2026-11-19
 */
import type { Context } from '@deepseek-ai/cordis'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type {} from 'agent-tools'

// 这些工具的 filename 是输出路径；读取文件的工具保留原参数。
const toolsSavingFiles = new Set([
    'browser_console_messages',
    'browser_evaluate',
    'browser_find',
    'browser_network_request',
    'browser_network_requests',
    'browser_pdf_save',
    'browser_snapshot',
    'browser_start_video',
    'browser_storage_state',
    'browser_take_screenshot',
])

/**
 * 启动固定的 Playwright MCP 子进程，发现并注册其工具。
 * @param ctx 提供 agentTools 的 Cordis 上下文。
 * @returns 向 Cordis 提供关闭 MCP 连接的清理函数，并在工具注册完成后结束。
 */
async function* apply(ctx: Context) {
    const client = new Client({ name: 'VelinXAG', version: '1.0.0' })
    // 让 npx 使用本包的 package.json，避免触发项目根目录的 pnpm 校验。
    const packageDirectory = resolve(import.meta.dirname, '..')
    const outputDirectory = resolve('.temp')
    const transport = new StdioClientTransport({
        command: 'npx',
        args: [`--prefix=${packageDirectory}`, '-y', '@playwright/mcp@latest', `--output-dir=${outputDirectory}`],
    })

    yield () => client.close()
    await client.connect(transport)
    const { tools } = await client.listTools()

    for (const tool of tools) {
        ctx.agentTools.append({
            definition: {
                type: 'function',
                function: {
                    name: tool.name,
                    description: tool.description ?? '',
                    parameters: tool.inputSchema,
                },
            },

            /**
             * 将显式命名的输出文件定向到 .temp，转发参数并保留完整的 MCP 结果。
             * @param args 模型传入的 JSON 对象。
             * @returns 包含 MCP 结果或参数错误的工具消息。
             */
            async execute(args) {
                if (args === null || typeof args !== 'object' || Array.isArray(args)) {
                    return { role: 'tool', content: 'Error: MCP 工具参数必须是 JSON 对象' }
                }
                let parameters = args as Record<string, unknown>
                const { filename } = parameters
                if (toolsSavingFiles.has(tool.name) && typeof filename === 'string' && filename && filename !== '<auto>') {
                    // 工具返回的 .temp 相对路径也可以作为下次调用的文件名。
                    const path = resolve(outputDirectory, filename.replace(/^\.temp[\\/]/, ''))
                    const name = relative(outputDirectory, path)
                    if (!name || name === '..' || name.startsWith(`..${sep}`) || isAbsolute(name)) {
                        return { role: 'tool', content: 'Error: Playwright 输出文件必须位于 .temp 目录下' }
                    }
                    parameters = { ...parameters, filename: path }
                }
                const result = await client.callTool({
                    name: tool.name,
                    arguments: parameters,
                })
                return { role: 'tool', content: JSON.stringify(result) }
            },
        })
    }
}

export default { inject: ['agentTools'], apply }
