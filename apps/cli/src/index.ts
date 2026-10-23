/**
 * 启动一次终端对话：加载应用、读取用户输入、调用 AgentLoopService 并打印回复。
 * 在成功或异常结束后关闭输入接口，并释放应用插件。
 * @author VelinX
 * @date 2026-10-23
 */
import boot from 'app-boot'
import { createInterface } from 'node:readline/promises'

const ctx = await boot('cli')
const terminal = createInterface({
  input: process.stdin,
  output: process.stdout
})

while (true) {
  try {
    const input = await terminal.question('请输入问题：')
    const reply = await ctx.agentLoop.chat(input)

    console.log(`\n助手：${reply}\n`)
  } catch (error) {
    console.error('发生错误：', error)
    terminal.close()
    await ctx.fiber.dispose()
    break
  } finally {

  }
}