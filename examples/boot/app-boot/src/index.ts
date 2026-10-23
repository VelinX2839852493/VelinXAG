import { Context } from '@deepseek-ai/cordis'
import ChatCompletionsLlm from 'llm'
import AgentLoopServiceImpl from 'agent-loop'

// 声明自定义事件及其参数类型。
declare module '@deepseek-ai/cordis' {
  interface Events {
    hello(name: string): void
  }
}

const app = new Context()
// 类继承service，里面自己注册
await app.plugin(ChatCompletionsLlm)
await app.plugin(AgentLoopServiceImpl)
console.log(app.agentLoop.chat('你好'))

// 类手动注册
await app.plugin((ctx: Context) => {
  ctx.on('hello', (name) => {
    console.log(`Hello, ${name}!`)
  })
})

// 触发事件。
app.emit('hello', 'Cordis')

// 释放插件和事件监听。
await app.fiber.dispose()