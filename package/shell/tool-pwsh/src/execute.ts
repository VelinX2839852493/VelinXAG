/**
 * 注册 PowerShell 工具：普通命令使用工作区沙箱，明确申请更宽权限时才触发审批。
 * 批准只影响当前进程；没有审批器、拒绝或异常时不执行越界命令。
 * 命令异步执行，结束后才返回工具结果，等待期间不阻塞应用。
 * @author VelinX
 * @date 2026-11-14
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SandboxApprovalRequest } from 'agent'
import type {} from 'agent-tools'
import type {} from 'sandbox'
import childProcess from 'node:child_process'
import { join } from 'node:path'
import type { PwshArgs } from './type.ts'

/**
 * 注册默认受限、可单次申请升级的 PowerShell 命令工具。
 * @param ctx 提供 agentTools 和 sandbox 服务的插件上下文。
 * @param workspace 固定目录或读取当前工作区的函数，用作工作目录和默认写入边界。
 * @returns 无返回值；向工具集合注册 pwsh。
 */
export function applyPwshTool(ctx: Context, workspace: string | (() => string)): void {
    /**
     * 构造 PowerShell 启动参数，根据本次审批结果选择沙箱并异步执行。
     * @param command 已通过入口校验的 PowerShell 命令。
     * @param approved 本次命令是否已获准在沙箱外执行。
     * @param workspaceRoot 本次命令开始时使用的工作区。
     * @returns 命令结束后提供退出状态、标准输出、错误输出及进程错误的 Promise。
     */
    function runCommand(command: string, approved: boolean, workspaceRoot: string): Promise<{
        status: number | null
        stdout: string
        stderr: string
        error: Error | undefined
    }> {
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

        let argv = [
            powershell,
            '-NoLogo', '-NoProfile', '-NonInteractive',
            '-OutputFormat', 'Text',
            '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64'),
        ]
        if (!approved) {
            argv = ctx.sandbox.confine(argv, { mode: 'workspace-write', workspaceRoot: workspaceRoot })
        }

        return new Promise(resolve => {
            const child = childProcess.execFile(argv[0]!, argv.slice(1), {
                cwd: workspaceRoot,
                encoding: 'utf8',
                windowsHide: true,
            }, (error, stdout, stderr) => {
                const status = error === null ? 0
                    : typeof error.code === 'number' ? error.code : null
                resolve({
                    status: status,
                    stdout: stdout,
                    stderr: stderr,
                    error: error !== null && typeof error.code !== 'number' ? error : undefined,
                })
            })
            // 立即提供 EOF，保持原先不接受交互输入的行为。
            child.stdin?.end()
        })
    }

    ctx.agentTools.append({
        definition: {
            type: 'function',
            function: {
                name: 'pwsh',
                get description() {
                    let workspaceDescription: string
                    try {
                        const workspaceRoot = typeof workspace === 'string' ? workspace : workspace()
                        workspaceDescription = `当前工作区（命令启动目录）为「${workspaceRoot}」。`
                    } catch {
                        workspaceDescription = '当前工作区路径无法解析，请检查工作区配置。'
                    }
                    return '在运行 VelinXAG 的 Windows 主机上本地执行 PowerShell 命令，返回退出码、标准输出和错误输出。'
                        + workspaceDescription
                        + '默认使用同一台主机上的 workspace-write 沙箱，无需审批。'
                        + '判断图形窗口是否会出现在用户桌面时，请核对程序的启动模式和进程所在的 Windows 桌面会话。'
                        + '结合 stdout、stderr、error 和退出码判断用户请求是否完成。即使退出码为 0，也要留意输出中报告的异常、回退结果或部分完成。'
                        + '若操作明确需要沙箱外权限，或有具体迹象表明沙箱限制阻止任务完成，使用 sandbox_permissions: danger-full-access 发起单次审批。'
                        + '重试前检查已产生的影响，只申请完成任务所需的操作，并在 justification 中说明权限需求、判断依据和操作范围。'
                        + '普通命令错误按实际原因排查。只有审批通过才会在沙箱外执行。'
                },
                parameters: {
                    type: 'object',
                    properties: {
                        command: { type: 'string' },
                        sandbox_permissions: {
                            type: 'string',
                            enum: ['workspace-write', 'danger-full-access'],
                            description: '默认 workspace-write；只有申请更宽权限时才需要指定 danger-full-access。',
                        },
                        justification: { type: 'string', description: '为什么此命令需要沙箱外权限。' },
                    },
                    required: ['command'],
                },
            },
        },

        async execute(args, exec) {
            try {
                const { command, sandbox_permissions, justification } = args as PwshArgs
                // 等价展开：
                // const options = args as PwshArgs
                // const command = options.command
                // const sandbox_permissions = options.sandbox_permissions
                // const justification = options.justification
                if (typeof command !== 'string' || command.trim().length === 0) {
                    throw new Error('command 必须是非空字符串')
                }
                if (sandbox_permissions !== undefined
                    && sandbox_permissions !== 'workspace-write'
                    && sandbox_permissions !== 'danger-full-access') {
                    throw new Error('不支持的 sandbox_permissions')
                }

                const workspaceRoot = typeof workspace === 'string' ? workspace : workspace()
                let approved = false
                if (sandbox_permissions === 'danger-full-access') {
                    if (typeof justification !== 'string' || justification.trim().length === 0) {
                        throw new Error('申请沙箱权限升级必须提供 justification')
                    }
                    if (exec.agent === undefined || exec.callId === undefined) {
                        throw new Error('权限升级审批缺少当前 Agent 或工具调用 ID')
                    }
                    const request: SandboxApprovalRequest = {
                        agent: exec.agent,
                        callId: exec.callId,
                        tool: 'pwsh',
                        command: command,
                        workspaceRoot: workspaceRoot,
                        currentMode: 'workspace-write',
                        requestedMode: 'danger-full-access',
                        justification: justification,
                        allowed: false,
                        reason: '未注册审批器或未获批准',
                    }
                    await ctx.serial('sandbox/approval', request)
                    if (!request.allowed) {
                        throw new Error(`沙箱权限升级被拒绝：${request.reason}`)
                    }
                    approved = true
                }

                const result = await runCommand(command, approved, workspaceRoot)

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
