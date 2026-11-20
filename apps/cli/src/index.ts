/**
 * 连续读取终端输入并打印流式回复；运行时 Ctrl+C 取消，空闲时 Ctrl+C 退出。
 * 退出时先等待当前任务收尾，再关闭终端和释放应用插件。
 * 通过应用 API 打开会话，显示回复、耗时和轮次失败，失败后仍可继续提问。
 * /llm 查看已保存的接口配置，/llm 名称 切换并保存当前选择。
 * /llm-test 测试当前模型连接并显示请求耗时。
 * /think 查看或切换思考强度。
 * /workspace 查看、保存或切换本地工具的工作区。
 * @author VelinX
 * @date 2026-11-18
 */
import boot from 'app-boot'
import { createInterface } from 'node:readline/promises'
import { Logger } from '@deepseek-ai/cordis'
import type {} from 'app-api'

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

// API 打开会话时只恢复内存历史，不重复写入持久化记录。
const session = await ctx.api.sessions.open('2')



let lastType: 'reasoning_content' | 'content' | undefined
let replyFinishedAt: number | undefined

// 启动时注册一次；收到当前会话的流式事件就输出。
session.onStream(delta => {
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
session.onTurnError(message => {
  console.error('\n本轮回复失败：', message)
})

// 最终回复事件到达时结束计时，终端在当前轮收尾后显示耗时。
session.onTurnEnd(() => {
  replyFinishedAt = performance.now()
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
  if (session.status === 'running') {
    cancelling = true
    session.cancel()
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
  session.cancel({ kind: 'disposed' })
}

terminal.on('SIGINT', onInterrupt)
terminal.on('close', onClose)
process.on('SIGINT', onInterrupt)

try {
  while (!exiting) {
    const input = await terminal.question('请输入问题：', { signal: questions.signal })
    if (exiting) break
    const command = input.trim()
    const thinkCommand = /^\/think(?:\s+(.+))?$/.exec(command)
    if (thinkCommand) {
      try {
        const name = thinkCommand[1]
        if (name) {
          ctx.api.settings.selectThinkOption(name)
          console.log(`已切换思考强度：${name}`)
        } else {
          for (const { name, selected } of ctx.api.settings.listThinkOptions()) {
            console.log(`${selected ? '*' : ' '} ${name}`)
          }
          console.log('使用 /think 档位 切换。* 标记当前档位。')
        }
      } catch (error) {
        console.error(error instanceof Error ? error.message : '思考强度设置失败')
      }
      continue
    }

    if (command === '/llm-test') {
      try {
        const { elapsedMs } = await ctx.api.settings.testLlmConnection()
        console.log(`LLM 连接测试成功，耗时：${elapsedMs} ms`)
      } catch (error) {
        console.error(error instanceof Error ? error.message : 'LLM 连接测试失败')
      }
      continue
    }

    const llmCommand = /^\/llm(?:\s+(.+))?$/.exec(command)
    if (llmCommand) {
      try {
        const optionName = llmCommand[1]?.trim()
        if (optionName) {
          ctx.api.settings.selectLlmProfile(optionName)
          console.log(`已切换 LLM 配置：${optionName}`)
        } else {
          const options = ctx.api.settings.listLlmProfiles()
          console.log('已保存的 LLM 配置（* 为当前选择）：')
          for (const option of options) {
            console.log(`${option.selected ? '*' : ' '} ${option.name}`)
          }
          console.log('使用 /llm 名称 切换配置。')
          console.log('使用 /llm-test 测试当前配置。')
        }
      } catch (error) {
        console.error(error instanceof Error ? error.message : 'LLM 配置操作失败')
      }
      continue
    }

    const workspaceCommand = /^\/workspace(?:\s+(.+))?$/.exec(command)
    if (workspaceCommand) {
      const action = workspaceCommand[1]
      const save = /^save\s+(\S+)\s+(.+)$/.exec(action ?? '')
      const select = /^use\s+(.+)$/.exec(action ?? '')
      try {
        if (save?.[1] && save[2]) {
          const workspace = ctx.api.settings.saveWorkspaceProfile(save[1], { root: save[2] })
          console.log(`已保存工作区${workspace.selected ? '（当前）' : ''} ${workspace.name}：${workspace.root}`)
        } else if (select?.[1]) {
          const workspace = ctx.api.settings.selectWorkspaceProfile(select[1])
          console.log(`已切换工作区 ${workspace.name}：${workspace.root}`)
        } else {
          if (action === undefined) {
            const workspaces = ctx.api.settings.listWorkspaceProfiles()
            if (!workspaces.length) console.log('尚未保存工作区。')
            for (const { selected, name, root } of workspaces) {
              console.log(`${selected ? '*' : ' '} ${name}：${root}`)
            }
          }
          console.log('使用 /workspace save 名称 路径 保存，/workspace use 名称 切换。* 标记当前工作区。')
        }
      } catch (error) {
        console.error(error instanceof Error ? error.message : '工作区配置操作失败')
      }
      continue
    }

    lastType = undefined
    replyFinishedAt = undefined
    // 后续输入始终调用这个实例。
    const submittedAt = performance.now()
    session.send(input)
    await session.whenIdle()
    if (!cancelling && !exiting && replyFinishedAt !== undefined) {
      process.stdout.write(`\n回复耗时：${Math.round(replyFinishedAt - submittedAt)} ms`)
    }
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
  session.cancel({ kind: 'disposed' })
  // 执行错误可能已在主循环报告；这里只确保释放前已没有运行中的任务。
  try {
    await session.whenIdle()
  } catch (error) {
    if (error !== reportedError) console.error('任务收尾失败：', error)
  } finally {
    await ctx.fiber.dispose()
  }
}
