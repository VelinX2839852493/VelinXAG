import type { Context } from '@deepseek-ai/cordis'
import type {} from 'agent-tools'
import type {} from 'sandbox'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import type { ReadArgs } from './type.ts'

export function applyReadTool(ctx: Context, workspaceRoot: string): void {
    ctx.agentTools.append({
        definition: {
            type: 'function',
            function: {
                name: 'read',
                description: '读取 UTF-8 文本文件',
                parameters: {
                    type: 'object',
                    properties: {
                        file_path: { type: 'string' },
                    },
                    required: ['file_path'],
                },
            },
        },

        async execute(args) {
            const { file_path } = args as ReadArgs
            const filePath = resolve(workspaceRoot, file_path)

            const argv = ctx.sandbox.confine([
                process.execPath, '-e', `
                    const fs = require('node:fs');
                    const filePath = JSON.parse(fs.readFileSync(0, 'utf8'));
                    process.stdout.write(fs.readFileSync(filePath, 'utf8'));
                `,
            ], { mode: 'read-only', workspaceRoot })

            const content = execFileSync(argv[0]!, argv.slice(1), {
                cwd: workspaceRoot,
                input: JSON.stringify(filePath),
                encoding: 'utf8',
                windowsHide: true,
            })

            return { role: 'tool', content }
        },
    })
}