/**
 * 连续读取终端输入并打印流式回复；运行时 Ctrl+C 取消，空闲时 Ctrl+C 退出。
 * 退出时先等待当前任务收尾，再关闭终端和释放应用插件。
 * 通过 Agent 轮次失败事件显示原因，失败后仍可继续提问。
 * /llm 查看已保存的接口配置，/llm 名称 切换并保存当前选择。
 * @author VelinX
 * @date 2026-11-17
 */
import boot from 'app-boot'
import { createInterface } from 'node:readline/promises'
import { Logger } from '@deepseek-ai/cordis'
import type {} from 'agent'
import type {} from 'settings'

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

const agent = ctx.agentLoop.create(session, sessionId,{think:'high'})



let lastType: 'reasoning_content' | 'content' | undefined

// 启动时注册一次；收到当前会话的流式事件就输出。
ctx.on('agent/stream', ({ sessionId, delta }) => {
  if (sessionId !== agent.sessionId) return
  for (const type of ['reasoning_content', 'content'] as const) {
    const text = delta[type]
    if (!text) continue
    if (lastType !== type) {
      process.stdout.write(type === 'reasoning_content' ? '\n思考：\n' : '\n助手：\n')
      lastType = type
    }
    process.stdout.write(text)
  }
})

// 轮次失败由 AgentLoop 处理；CLI 只按当前会话显示原因，不识别底层模型错误。
ctx.on('agent/turn-error', async ({ sessionId, message }) => {
  if (sessionId !== agent.sessionId) return
  console.error('\n本轮回复失败：', message)
})

const terminal = createInterface({
  input: process.stdin,
  output: process.stdout
})

const questions = new AbortController()
let exiting = false
let cancelling = false
let reportedError: unknown

/**
 * 处理终端按键或进程 SIGINT：运行时请求取消，空闲时结束提问。
 * @returns 无返回值；重复取消不会再次操作正在收尾的任务。
 */
function onInterrupt(): void {
  if (cancelling) return
  if (agent.status === 'running') {
    cancelling = true
    agent.cancel()
    process.stdout.write('\n正在取消，等待当前调用结束…\n')
    return
  }
  terminal.close()
}

/**
 * 处理 Ctrl+D、输入关闭或主动退出，取消未结束的任务及当前提问。
 * @returns 无返回值；实际资源释放由外层 finally 等待完成。
 */
function onClose(): void {
  exiting = true
  questions.abort()
  agent.cancel({ kind: 'disposed' })
}

terminal.on('SIGINT', onInterrupt)
terminal.on('close', onClose)
process.on('SIGINT', onInterrupt)

try {
  while (!exiting) {
    const input = await terminal.question('请输入问题：', { signal: questions.signal })
    if (exiting) break
    const llmCommand = /^\/llm(?:\s+(.+))?$/.exec(input.trim())
    if (llmCommand) {
      try {
        const optionName = llmCommand[1]?.trim()
        if (optionName) {
          ctx.settings.selectOption('llm', optionName)
          console.log(`已切换 LLM 配置：${optionName}`)
        } else {
          const options = ctx.settings.listOptions('llm')
          console.log('已保存的 LLM 配置（* 为当前选择）：')
          for (const option of options) {
            console.log(`${option.selected ? '*' : ' '} ${option.name}`)
          }
          console.log('使用 /llm 名称 切换配置。')
        }
      } catch (error) {
        console.error(error instanceof Error ? error.message : 'LLM 配置操作失败')
      }
      continue
    }
    lastType = undefined
    // 后续输入始终调用这个实例。
    agent.followup({ role: 'user', content: input })
    await agent.whenIdle()
    process.stdout.write(cancelling ? '\n已取消。\n\n' : '\n\n')
    cancelling = false
  }
} catch (error) {
  if (!exiting) {
    reportedError = error
    console.error('发生错误：', error)
  }
} finally {
  terminal.off('SIGINT', onInterrupt)
  terminal.off('close', onClose)
  process.off('SIGINT', onInterrupt)
  terminal.close()
  agent.cancel({ kind: 'disposed' })
  // 执行错误可能已在主循环报告；这里只确保释放前已没有运行中的任务。
  try {
    await agent.whenIdle()
  } catch (error) {
    if (error !== reportedError) console.error('任务收尾失败：', error)
  } finally {
    await ctx.fiber.dispose()
  }
}
