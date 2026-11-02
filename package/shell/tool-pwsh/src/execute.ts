import type { Context } from '@deepseek-ai/cordis'
import type {} from 'agent-tools'
import type {} from 'sandbox'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import type { PwshArgs } from './type.ts'

/** 注册通过 Windows 沙箱执行的 PowerShell 命令工具。 */
export function applyPwshTool(ctx: Context,workspaceRoot: string): void {
    ctx.agentTools.append({
        definition: {
            type: 'function',
            function: {
                name: 'pwsh',
                description: `执行 Windows PowerShell 命令，返回退出码、标准输出和错误输出。工作目录固定为 ${workspaceRoot}；每次启动新进程，写入受工作区沙箱约束。`,
                parameters: {
                    type: 'object',
                    properties: {
                        command: { type: 'string' },
                    },
                    required: ['command'],
                },
            },
        },

        async execute(args) {
            try {
                const { command } = args as PwshArgs
                const powershell = join(
                    process.env.SystemRoot!,
                    'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe',
                )
                const script =
                    '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); '
                    + '$OutputEncoding = [Console]::OutputEncoding; '
                    + '$ErrorActionPreference = "Stop"; $ProgressPreference = "SilentlyContinue"; '
                    + command
                    + '\nif ($null -ne $LASTEXITCODE) { exit $LASTEXITCODE }'

                const argv = ctx.sandbox.confine([
                    powershell,
                    '-NoLogo', '-NoProfile', '-NonInteractive',
                    '-OutputFormat', 'Text',
                    '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64'),
                ], { mode: 'workspace-write', workspaceRoot })

                const result = spawnSync(argv[0]!, argv.slice(1), {
                    cwd: workspaceRoot,
                    encoding: 'utf8',
                    windowsHide: true,
                    stdio: ['ignore', 'pipe', 'pipe'],
                })

                return {
                    role: 'tool',
                    content: JSON.stringify({
                        ok: result.status === 0,
                        exit_code: result.status,
                        stdout: result.stdout,
                        stderr: result.stderr,
                        error: result.error?.message,
                    }),
                }
            } catch (error) {
                return {
                    role: 'tool',
                    content: JSON.stringify({
                        ok: false,
                        error: error instanceof Error ? error.message : String(error),
                    }),
                }
            }
        },
    })
}
