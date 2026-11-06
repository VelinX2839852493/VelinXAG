/**
 * 注册图片附件服务，在用户消息落盘前通过事件回调接入图片处理。
 * 消息中的图片依次缩放落盘并保存路径，读取时将已保存图片转换为模型使用的 data URL。
 * @author VelinX
 * @date 2026-11-06
 */
import type { AttachmentStore } from './type.ts'
import type { Message } from 'llm'
import { Context, Service } from '@deepseek-ai/cordis'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import sharp from 'sharp'


declare module '@deepseek-ai/cordis' {
    /** 为 Cordis 上下文补充附件服务接口。 */
    interface Context {
        attachments: AttachmentStore
    }
}

/** AttachmentStore 的实现。 */
export default class AttachmentStoreImpl extends Service implements AttachmentStore {

    /**
     * 注册附件服务及用户消息处理回调。
     * @param ctx Cordis 提供的插件上下文。
     */
    constructor(ctx: Context) {
        super(ctx, 'attachments')

        /**
         * 在用户消息落盘前处理其中的图片。
         * @param payload 当前 Agent 和待保存的消息内容。
         * @returns 图片处理完成后更新 payload.content，纯文字直接通过。
         */
        ctx.on('agent/pre-message', async (payload) => {

            if (typeof payload.content === 'string'
                || !payload.content.some(part => part.type === 'image_url')) return

            /*
            if (typeof payload.content === 'string') {
                return
            }

            let hasImage = false
            for (const part of payload.content) {
                if (part.type === 'image_url') {
                    hasImage = true
                    break
                }
            }

            if (!hasImage) {
                return
            }
            */

            payload.content = await this.admitPromptContent(payload.content)
        })

        /**
         * 在请求模型前将本地图片路径转换为 data URL，不修改历史消息。
         * @param payload 当前 Agent 和本次请求的消息数组，图片地址均为已保存的本地路径。
         * @returns 图片读取完成后更新 payload.memory。
         */
        ctx.on('agent/pre-step', async (payload) => {
            payload.memory = await Promise.all(
                payload.memory.map(async (message) => {
                    if (typeof message.content === 'string') return message

                    const content = await Promise.all(
                        message.content.map(async (part) => {
                            if (part.type === 'text') return part

                            return {
                                ...part,
                                image_url: {
                                    url: await this.readImageRequest(part.image_url.url),
                                },
                            }
                        }),
                    )

                    return { ...message, content }
                }),
            )

            /* 基础流程对照：下面逐条等待，上面的 Promise.all 则并发读取。
            const memory: Message[] = []

            for (const message of payload.memory) {
                if (typeof message.content === 'string') {
                    memory.push(message)
                    continue
                }

                const content: Message['content'] = []
                for (const part of message.content) {
                    if (part.type === 'text') {
                        content.push(part)
                    } else {
                        const imageUrl = await this.readImageRequest(part.image_url.url)
                        content.push({
                            type: 'image_url',
                            image_url: { url: imageUrl },
                        })
                    }
                }

                const requestMessage: Message = {
                    role: message.role,
                    content: content,
                }
                if (message.reasoning_content !== undefined) {
                    requestMessage.reasoning_content = message.reasoning_content
                }
                if (message.tool_calls !== undefined) {
                    requestMessage.tool_calls = message.tool_calls
                }
                if (message.tool_call_id !== undefined) {
                    requestMessage.tool_call_id = message.tool_call_id
                }

                memory.push(requestMessage)
            }

            payload.memory = memory
            */
        })

    }


    /**
     * 读取图片并按 DSH 的总像素预算及长边上限缩放，保持比例且不放大。
     * @param url 图片 URL 或 data URL。
     * @returns data/attachments 下已保存图片的绝对路径。
     */
    async saveImage(url: string): Promise<string> {
        const response = await fetch(url)
        if (!response.ok) throw new Error(`读取图片失败：HTTP ${response.status}`)

        const image = sharp(Buffer.from(await response.arrayBuffer()), { limitInputPixels: 64_000_000 })
        /*
        const sourceBytes = await response.arrayBuffer()
        const source = Buffer.from(sourceBytes)
        const image = sharp(source, { limitInputPixels: 64_000_000 })
        */

        const metadata = await image.metadata()
        const { width, height } = metadata.autoOrient
        /*
        const width = metadata.autoOrient.width
        const height = metadata.autoOrient.height
        */

        const scale = Math.min(
            1,
            Math.sqrt((2048 * 2048) / (width * height)),
            8192 / Math.max(width, height),
        )
        /*
        let scale = 1
        const pixelScale = Math.sqrt((2048 * 2048) / (width * height))
        if (pixelScale < scale) {
            scale = pixelScale
        }

        let longEdge = width
        if (height > width) {
            longEdge = height
        }

        const edgeScale = 8192 / longEdge
        if (edgeScale < scale) {
            scale = edgeScale
        }
        */

        const resized = image.rotate().toColourspace('srgb').resize({
            width: Math.max(1, Math.floor(width * scale)),
            height: Math.max(1, Math.floor(height * scale)),
            fit: 'inside',
            withoutEnlargement: true,
        })
        /*
        let targetWidth = Math.floor(width * scale)
        let targetHeight = Math.floor(height * scale)
        if (targetWidth < 1) {
            targetWidth = 1
        }
        if (targetHeight < 1) {
            targetHeight = 1
        }

        const oriented = image.rotate()
        const colored = oriented.toColourspace('srgb')
        const resized = colored.resize({
            width: targetWidth,
            height: targetHeight,
            fit: 'inside',
            withoutEnlargement: true,
        })
        */

        const data = await (metadata.hasAlpha
            ? resized.webp({ quality: 85, effort: 0 })
            : resized.jpeg({ quality: 85 })).toBuffer()
        /*
        let data: Buffer
        if (metadata.hasAlpha) {
            data = await resized.webp({ quality: 85, effort: 0 }).toBuffer()
        } else {
            data = await resized.jpeg({ quality: 85 }).toBuffer()
        }
        */

        const directory = resolve('data/attachments')
        const hash = createHash('sha256').update(data).digest('hex')
        /*
        const hasher = createHash('sha256')
        hasher.update(data)
        const hash = hasher.digest('hex')
        */

        const path = resolve(directory, `${hash}.${metadata.hasAlpha ? 'webp' : 'jpg'}`)
        /*
        let extension = 'jpg'
        if (metadata.hasAlpha) {
            extension = 'webp'
        }
        const path = resolve(directory, hash + '.' + extension)
        */
        await mkdir(directory, { recursive: true })
        await writeFile(path, data)
        return path
    }

    /**
     * 依次保存消息中的图片，保留文本和顺序，不修改传入的消息内容。
     * @param content 原项目的消息内容。
     * @returns 图片地址替换为本地路径后的消息内容；任一图片保存失败时拒绝。
     */
    async admitPromptContent(content: Message['content']): Promise<Message['content']> {
        if (typeof content === 'string') return content
        /*
        if (typeof content === 'string') {
            return content
        }
        */

        const result: Exclude<Message['content'], string> = []
        /*
        type ContentArray = (
            | { type: 'text'; text: string }
            | { type: 'image_url'; image_url: { url: string } }
        )[]
        const result: ContentArray = []
        */
        for (const part of content) {
            if (part.type === 'text') {
                result.push(part)
            } else {
                result.push({
                    type: 'image_url',
                    image_url: { url: await this.saveImage(part.image_url.url) },
                })
                /*
                const path = await this.saveImage(part.image_url.url)
                result.push({
                    type: 'image_url',
                    image_url: { url: path },
                })
                */
            }
        }
        return result
    }

    /**
     * 读取 saveImage 保存的 JPEG 或 WebP 图片，并编码为 data URL。
     * @param ref saveImage 返回的图片绝对路径。
     * @returns 模型可接收的图片 data URL；文件读取失败时拒绝。
     */
    async readImageRequest(ref: string): Promise<string> {
        const data = await readFile(ref)
        const mediaType = ref.endsWith('.webp') ? 'image/webp' : 'image/jpeg'
        /*
        const extension = '.webp'
        let isWebp = true
        for (let index = 0; index < extension.length; index++) {
            const pathIndex = ref.length - extension.length + index
            if (ref[pathIndex] !== extension[index]) {
                isWebp = false
                break
            }
        }

        let mediaType = 'image/jpeg'
        if (isWebp) {
            mediaType = 'image/webp'
        }
        */

        return `data:${mediaType};base64,${data.toString('base64')}`
        /*
        const base64 = data.toString('base64')
        return 'data:' + mediaType + ';base64,' + base64
        */
    }
}
