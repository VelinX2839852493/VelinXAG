/**
 * 定义图片附件服务，直接沿用项目现有的 Message 消息结构。
 * 图片以 image_url.url 传入，保存后用字符串引用衔接后续读取。
 * @author VelinX
 * @date 2026-11-06
 */
import type { Message } from 'llm'

/** 由 AttachmentStoreImpl 实现并注册为 ctx.attachments。 */
export interface AttachmentStore {
    /**
     * 读取图片并等比例缩放，保存到 data/attachments。
     * @param url 图片来源地址，支持图片 URL 或 data URL。
     * @returns 已保存图片的绝对路径。
     */
    saveImage(url: string): Promise<string>

    /**
     * 保存消息中的图片，将 image_url.url 替换为保存后的引用，保留文字和顺序。
     * @param content 项目现有的用户消息内容。
     * @returns 处理后的消息内容，结构与输入一致。
     */
    admitPromptContent(content: Message['content']): Promise<Message['content']>

    /**
     * 读取 saveImage 保存的 JPEG 或 WebP 图片，转换为模型可接收的图片地址。
     * @param ref saveImage 返回的图片绝对路径。
     * @returns 可放入 image_url.url 的图片 data URL；文件读取失败时拒绝。
     */
    readImageRequest(ref: string): Promise<string>
}
