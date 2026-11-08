/**
 * 注册独立的 read_image 工具：在只读沙箱中读取本地图片，交给附件服务保存和缩放。
 * 工具结果保留图片路径引用，现有请求前回调将其转换为模型可见的图片内容。
 * @author VelinX
 * @date 2026-11-07
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from 'agent-tools'
import type {} from 'attachment'
import type {} from 'sandbox'
import { execFileSync } from 'node:child_process'
import { extname, resolve } from 'node:path'

/** 独立图片工具配置；不影响文本文件工具。 */
export interface Config {
    workspaceRoot?: string
}

/** 模型传入的本地图片读取参数，仅供本包使用。 */
interface ReadImageArgs {
    file_path: string
}

const IMAGE_MEDIA_TYPES: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
}

/**
 * 注册本地图片读取工具，复用附件服务的解码、缩放和持久化能力。
 * @param ctx 提供 agentTools、sandbox 和 attachments 的插件上下文。
 * @param config 图片相对路径的工作目录；默认与现有终端工具一致。
 * @returns 无返回值；向工具集合注册 read_image。
 */
function apply(ctx: Context, config: Config = {}): void {
    const workspaceRoot = resolve(config.workspaceRoot ?? String.raw`C:\Users\28398\Desktop\test`)
    // 等价展开：
    // let configuredRoot = config.workspaceRoot
    // if (configuredRoot === undefined) configuredRoot = String.raw`C:\Users\28398\Desktop\test`
    // const workspaceRoot = resolve(configuredRoot)
    ctx.agentTools.append({
        definition: {
            type: 'function',
            function: {
                name: 'read_image',
                description: `读取本地 PNG/JPEG/WebP/GIF 图片并返回图片本身，适用于查看浏览器截图。相对路径以 ${workspaceRoot} 为基准；单张源文件最多 50 MiB，大图由附件服务自动缩放，无需自行计算像素或制作缩略图。`,
                parameters: {
                    type: 'object',
                    properties: {
                        file_path: { type: 'string', description: '要查看的本地图片路径。' },
                    },
                    required: ['file_path'],
                },
            },
        },

        /**
         * 读取并保存一张图片，将文字说明和图片引用作为工具结果返回。
         * @param args 模型传入的 file_path；在此工具入口校验。
         * @returns 成功时返回 text/image_url 内容数组，失败时返回错误文字。
         */
        async execute(args) {
            // 统一在工具边界返回读取错误，使模型可以更换路径后继续任务。
            try {
                const options = args as ReadImageArgs
                const filePath = options.file_path
                if (typeof filePath !== 'string' || filePath.trim().length === 0) {
                    throw new Error('file_path 必须是非空字符串')
                }
                const resolvedPath = resolve(workspaceRoot, filePath)
                const mediaType = IMAGE_MEDIA_TYPES[extname(resolvedPath).toLowerCase()]
                if (mediaType === undefined) {
                    throw new Error('read_image 只支持 PNG/JPEG/WebP/GIF 图片文件')
                }

                const argv = ctx.sandbox.confine([
                    process.execPath, '-e', `
                        const fs = require('node:fs');
                        const filePath = fs.readFileSync(0, 'utf8');
                        const info = fs.statSync(filePath);
                        if (!info.isFile()) throw new Error('目标不是普通文件');
                        if (info.size > 50 * 1024 * 1024) throw new Error('图片文件不能超过 50 MiB');
                        process.stdout.write(fs.readFileSync(filePath).toString('base64'));
                    `,
                ], { mode: 'read-only', workspaceRoot: workspaceRoot })
                const encoded = execFileSync(argv[0]!, argv.slice(1), {
                    cwd: workspaceRoot,
                    input: resolvedPath,
                    encoding: 'utf8',
                    // 50 MiB 源文件的 Base64 约为 66.7 MiB，预留到 70 MiB。
                    maxBuffer: 70 * 1024 * 1024,
                    windowsHide: true,
                    stdio: 'pipe',
                })
                const ref = await ctx.attachments.saveImage(`data:${mediaType};base64,${encoded}`)

                return {
                    role: 'tool',
                    content: [
                        { type: 'text', text: `<path>${resolvedPath}</path>\n<type>image</type>` },
                        { type: 'image_url', image_url: { url: ref } },
                    ],
                }
            } catch (error) {
                let message = String(error)
                if (error instanceof Error) message = error.message
                return { role: 'tool', content: `Error: ${message}` }
            }
        },
    })
}

export default { inject: ['agentTools', 'sandbox', 'attachments'], apply: apply }
