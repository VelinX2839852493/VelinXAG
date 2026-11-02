import type { Context } from '@deepseek-ai/cordis'
import type { } from 'agent-tools'
import type { } from 'sandbox'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import type { WriteArgs } from './type.ts'

export function applyWriteTool(ctx: Context, workspaceRoot: string): void {
    ctx.agentTools.append({
        definition: {
            type: 'function',
            function: {
                name: 'write',
                description: '创建或覆盖 UTF-8 文本文件，自动创建父目录',
                parameters: {
                    type: 'object',
                    properties: {
                        file_path: { type: 'string' },
                        content: { type: 'string' },
                    },
                    required: ['file_path', 'content'],
                },
            },
        },

        async execute(args) {
            const { file_path, content } = args as WriteArgs
            const filePath = resolve(workspaceRoot, file_path)

            const argv = ctx.sandbox.confine([
                process.execPath, '-e', `
                    const fs = require('node:fs');
                    const { dirname } = require('node:path');
                    const { file_path, content } = JSON.parse(fs.readFileSync(0, 'utf8'));

                    fs.mkdirSync(dirname(file_path), { recursive: true });
                    fs.writeFileSync(file_path, content, 'utf8');
                `,
            ], { mode: 'workspace-write', workspaceRoot })

            try {
                execFileSync(argv[0]!, argv.slice(1), {
                    cwd: workspaceRoot,
                    input: JSON.stringify({ file_path: filePath, content }),
                    encoding: 'utf8',
                    windowsHide: true,
                    stdio: 'pipe',
                })
            } catch (error) {
                return {
                    role: 'tool',
                    content: JSON.stringify({
                        ok: false,
                        error: 'WRITE_FAILED',
                        message: error instanceof Error
                            ? error.message
                            : String(error),
                        workspaceRoot,
                        file_path: filePath,
                    }),
                }
            }

            return {
                role: 'tool',
                content: JSON.stringify({ ok: true, file_path: filePath }),
            }
        },
    })
}