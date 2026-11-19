/**
 * 注册文本编辑工具，以新文本替换旧文本，默认唯一匹配，可显式替换全部。
 * @author VelinX
 * @date 2026-11-04
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from 'agent-tools'
import type {} from 'sandbox'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import type { WriteArgs } from './type.ts'

/**
 * @param ctx 提供工具注册和沙箱服务的上下文。
 * @param getWorkspaceRoot 读取本次路径解析和沙箱使用的工作目录。
 * @returns 无，向上下文注册 write 工具。
 */
export function applyWriteTool(ctx: Context, getWorkspaceRoot: () => string): void {
    
    ctx.agentTools.append({
        definition: {
            type: 'function',
            function: {
                name: 'write',
                description: '编辑已有 UTF-8 文本文件，将 old_string 精确替换为 new_string；默认要求唯一匹配，replace_all 为 true 时替换全部；new_string 为空字符串时删除匹配片段',
                parameters: {
                    type: 'object',
                    properties: {
                        file_path: { type: 'string' },
                        old_string: { type: 'string', description: '要替换的旧文本，不能为空，默认必须恰好匹配一次' },
                        new_string: { type: 'string', description: '替换后的文本，空字符串表示删除' },
                        replace_all: { type: 'boolean', description: '是否替换全部匹配，默认 false' },
                    },
                    required: ['file_path', 'old_string', 'new_string'],
                },
            },
        },

        async execute(args) {
            const { file_path, old_string, new_string, replace_all = false } = args as WriteArgs
            if (typeof file_path !== 'string' || file_path.trim().length === 0) {
                throw new Error('file_path 必须是非空字符串')
            }
            const workspaceRoot = getWorkspaceRoot()
            const filePath = resolve(workspaceRoot, file_path)

            const argv = ctx.sandbox.confine([
                process.execPath, '-e', `
                    const fs = require('node:fs');
                    const { file_path, old_string, new_string, replace_all } = JSON.parse(fs.readFileSync(0, 'utf8'));
                    if (typeof old_string !== 'string' || old_string.length === 0) {
                        throw new Error('old_string 必须是非空字符串');
                    }
                    if (typeof new_string !== 'string') throw new Error('new_string 必须是字符串');
                    if (typeof replace_all !== 'boolean') throw new Error('replace_all 必须是布尔值');
                    if (old_string === new_string) throw new Error('old_string 和 new_string 不能相同');

                    const original = fs.readFileSync(file_path, 'utf8');
                    const sample = original.slice(0, 4096);
                    const crlfCount = sample.split('\\r\\n').length - 1;
                    const useCRLF = crlfCount > sample.split('\\n').length - 1 - crlfCount;
                    const normalized = original.replaceAll('\\r\\n', '\\n');
                    const oldText = old_string.replaceAll('\\r\\n', '\\n');
                    const newText = new_string.replaceAll('\\r\\n', '\\n');
                    const parts = normalized.split(oldText);
                    if (parts.length === 1) throw new Error('未找到 old_string');
                    if (!replace_all && parts.length > 2) {
                        throw new Error('old_string 匹配多处，请提供更长的旧文本或设置 replace_all=true');
                    }
                    const updated = parts.join(newText);
                    fs.writeFileSync(file_path, useCRLF ? updated.replaceAll('\\n', '\\r\\n') : updated, 'utf8');
                `,
            ], { mode: 'workspace-write', workspaceRoot })

            try {
                execFileSync(argv[0]!, argv.slice(1), {
                    cwd: workspaceRoot,
                    input: JSON.stringify({ file_path: filePath, old_string, new_string, replace_all }),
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
