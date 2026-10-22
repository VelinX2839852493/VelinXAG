import { Context } from '@deepseek-ai/cordis'

// 声明自定义事件及其参数类型。
declare module '@deepseek-ai/cordis' {
  interface Events {
    hello(name: string): void
  }
}

const app = new Context()

// 注册插件，监听 hello 事件。
await app.plugin((ctx: Context) => {
  ctx.on('hello', (name) => {
    console.log(`Hello, ${name}!`)
  })
})

// 触发事件。
app.emit('hello', 'Cordis')

// 释放插件和事件监听。
await app.fiber.dispose()