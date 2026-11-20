/**
 * 连接 SnowLuma OneBot WebSocket，接收私聊文字和图片并通过应用 API 回复。
 * 退出或连接失败时关闭客户端并释放应用插件。
 * @author VelinX
 * @date 2026-11-05
 */
import { SnowLumaWebSocketClient } from '@snowluma/sdk'
import boot from 'app-boot'
import { createPrivateChatHandler } from './private-chat.ts'
import { Logger } from '@deepseek-ai/cordis'
import type {} from 'app-api'

const app = await boot('qq')

app.logger.exporter({
  levels: { default: Number(process.env.LOG_LEVEL ?? 3) },
  export(message) {
    const text = `[${message.name}] ${Logger.format(this, message)}`

    if (message.type === 'error' || message.type === 'warn') {
      console.error(text)
    } else {
      console.log(text)
    }
  },
})

const bot = new SnowLumaWebSocketClient({
    url: process.env.SNOWLUMA_WS_URL ?? 'ws://127.0.0.1:3001/',
    accessToken: process.env.SNOWLUMA_TOKEN ?? '',
    reconnect: true,
})

bot.onPrivateMessage(createPrivateChatHandler(app.api))
bot.on('open', () => console.info('QQ 私聊已连接'))
bot.on('error', (error: unknown) => console.error('QQ 连接错误：', error))

try {
    const stopped = new Promise<void>(resolve => {
        process.once('SIGINT', () => resolve())
        process.once('SIGTERM', () => resolve())
    })
    await bot.connect()
    await stopped
} finally {
    bot.close()
    await app.fiber.dispose()
}
