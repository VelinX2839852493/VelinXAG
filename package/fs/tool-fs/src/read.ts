/**
 * 注册按行区域读取工具，限制行数、单行长度和输出字节数，大文件流式扫描。
 * @author VelinX
 * @date 2026-11-04
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from 'agent-tools'
import type {} from 'sandbox'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import type { ReadArgs } from './type.ts'

/**
 * @param ctx 提供工具注册和沙箱服务的上下文。
 * @param getWorkspaceRoot 读取本次路径解析和沙箱使用的工作目录。
 * @returns 无，向上下文注册 read 工具。
 */
export function applyReadTool(ctx: Context, getWorkspaceRoot: () => string): void {
    ctx.agentTools.append({
        definition: {
            type: 'function',
            function: {
                name: 'read',
                description: '按行读取 UTF-8 文本文件并显示行号；offset 从 1 开始，limit 默认且最多为 2000 行；每行最多显示 2000 字符，所选文本最多 51200 字节；结果提示下一次读取的 offset',
                parameters: {
                    type: 'object',
                    properties: {
                        file_path: { type: 'string' },
                        offset: { type: 'integer', minimum: 1, description: '起始行号，从 1 开始，默认 1' },
                        limit: { type: 'integer', minimum: 1, maximum: 2000, description: '最多读取的行数，默认 2000' },
                    },
                    required: ['file_path'],
                },
            },
        },

        async execute(args) {
            const { file_path, offset = 1, limit = 2000 } = args as ReadArgs
            if (typeof file_path !== 'string' || file_path.trim().length === 0) {
                throw new Error('file_path 必须是非空字符串')
            }
            if (!Number.isSafeInteger(offset) || offset < 1) {
                throw new Error('offset 必须是大于或等于 1 的安全整数')
            }
            if (!Number.isSafeInteger(limit) || limit < 1 || limit > 2000) {
                throw new Error('limit 必须是 1 到 2000 之间的整数')
            }
            const workspaceRoot = getWorkspaceRoot()
            const filePath = resolve(workspaceRoot, file_path)

            const argv = ctx.sandbox.confine([
                process.execPath, '-e', `
                    const fs = require('node:fs');
                    const { filePath, offset, limit } = JSON.parse(fs.readFileSync(0, 'utf8'));

                    (async () => {
                        const info = fs.statSync(filePath);
                        if (!info.isFile()) throw new Error('目标不是普通文件');
                        const chunks = info.size >= 10 * 1024 * 1024
                            ? fs.createReadStream(filePath, { encoding: 'utf8' })
                            : [fs.readFileSync(filePath, 'utf8')];
                        const lines = [];
                        let totalLines = 0;
                        let outputBytes = 0;
                        let capped = false;
                        let lineBuffer = '';

                        /** 消费一行并更新读取窗口，无入参和返回值。 */
                        function consumeLine() {
                            totalLines++;
                            const raw = lineBuffer.endsWith('\\r') ? lineBuffer.slice(0, -1) : lineBuffer;
                            lineBuffer = '';
                            if (totalLines < offset || lines.length >= limit || capped) return;
                            const text = raw.length > 2000
                                ? raw.slice(0, 2000) + '... (line truncated to 2000 chars)'
                                : raw;
                            const bytes = Buffer.byteLength(text, 'utf8') + (lines.length > 0 ? 1 : 0);
                            if (outputBytes + bytes > 51200) {
                                capped = true;
                                return;
                            }
                            outputBytes += bytes;
                            lines.push(totalLines + ': ' + text);
                        }

                        for await (const chunk of chunks) {
                            let start = 0;
                            let end;
                            while ((end = chunk.indexOf('\\n', start)) !== -1) {
                                lineBuffer += chunk.slice(start, Math.min(end, start + Math.max(0, 2001 - lineBuffer.length)));
                                consumeLine();
                                start = end + 1;
                            }
                            lineBuffer += chunk.slice(start, start + Math.max(0, 2001 - lineBuffer.length));
                        }
                        if (lineBuffer.length > 0) consumeLine();
                        if (offset > totalLines && !(totalLines === 0 && offset === 1)) {
                            throw new Error('offset 超出文件行数：' + totalLines);
                        }
                        const endLine = offset + lines.length - 1;
                        const footer = capped
                            ? '(Output capped. Showing lines ' + offset + '-' + endLine + '. Use offset=' + (endLine + 1) + ' to continue.)'
                            : endLine < totalLines
                                ? '(Showing lines ' + offset + '-' + endLine + ' of ' + totalLines + '. Use offset=' + (endLine + 1) + ' to continue.)'
                                : '(End of file - total ' + totalLines + ' lines)';
                        process.stdout.write('<path>' + filePath + '</path>\\n<type>file</type>\\n<content>\\n'
                            + (lines.length > 0 ? lines.join('\\n') + '\\n\\n' : '') + footer + '\\n</content>');
                    })().catch(error => {
                        console.error(error.message);
                        process.exitCode = 1;
                    });
                `,
            ], { mode: 'read-only', workspaceRoot })

            const content = execFileSync(argv[0]!, argv.slice(1), {
                cwd: workspaceRoot,
                input: JSON.stringify({ filePath, offset, limit }),
                encoding: 'utf8',
                windowsHide: true,
                stdio: 'pipe',
            })

            return { role: 'tool', content }
        },
    })
}
