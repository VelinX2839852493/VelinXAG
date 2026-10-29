/**
 * 启动一次终端对话：加载应用、读取用户输入、调用 AgentLoopService 并打印回复。
 * 在成功或异常结束后关闭输入接口，并释放应用插件。
 * @author VelinX
 * @date 2026-10-23
 */
import boot from 'app-boot'
import { createInterface } from 'node:readline/promises'
import type { Agent } from 'agent'
import { Logger } from '@deepseek-ai/cordis'

const ctx = await boot('cli')


ctx.logger.exporter({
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

const sessionId = '2'
const session = ctx.sessionStore.create(sessionId)

// restore 是需要你补充的方法：只恢复内存，不发保存事件。
session.restore(
  await ctx.sessionPersistence.read(sessionId)
)

// 同一次 CLI 会话持续使用这个对象。
const agent: Agent = {
  session: session,
  status: 'idle',
  think: 'low',
  sessionId:sessionId 
}

const terminal = createInterface({
  input: process.stdin,
  output: process.stdout
})



while (true) {
  try {
    const input = await terminal.question('请输入问题：')
    const reply = await ctx.agentLoop.chat(agent,input)

    console.log(`\n助手：${reply}\n`)
  } catch (error) {
    console.error('发生错误：', error)
    terminal.close()
    await ctx.fiber.dispose()
    break
  } finally {

  }
}