/**
 * 注册 Cordis 文件日志输出器，将所有级别的日志同步追加到 logs/app.log。
 * 使用 Cordis 格式化日志正文，输出时间、级别和模块名，卸载时自动移除输出器。
 * @author VelinX
 * @date 2026-10-28
 */
import { Logger, type Context, type Exporter } from '@deepseek-ai/cordis'
import { appendFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 创建日志目录，并为当前插件注册文件输出器。
 * @param ctx Cordis 提供的插件上下文。
 * @returns 无返回值。
 */
export default function log(ctx: Context): void {
  const directory = resolve('./logs')
  mkdirSync(directory, { recursive: true })
  const file = resolve(directory, 'app.log')

  // const logLevel = Number(process.env.LOG_LEVEL ?? '3')

  const exporter: Exporter = {
    colors: false,
    levels: { default: 3 },

    /**
     * 将结构化日志格式化后追加到文件。
     * @param message Cordis 传入的日志记录。
     * @returns 无返回值。
     */
    export(message): void {
      const time = new Date(message.ts).toISOString()
      const text = Logger.format(exporter, message)
      appendFileSync(
        file,
        `${time} [${message.type.toUpperCase()}] [${message.name}] ${text}\n`,
        'utf8',
      )
    },
  }

  ctx.logger.exporter(exporter)
}
