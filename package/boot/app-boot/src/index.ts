import { Context } from '@deepseek-ai/cordis'
// import ChatCompletionsLlm from 'llm'
// import AgentLoopService from 'agent-loop'
// import PluginManagerService from 'plugin-manager'
import {readDesktopPlugins} from './profile.ts'



// 声明自定义事件及其参数类型。
declare module '@deepseek-ai/cordis' {
  interface Events {
    hello(name: string): void
  }
}

const desktopPlugins = readDesktopPlugins('./package/bundle/cordis.patch.yml')

const ctx = new Context()

for (const plugin of desktopPlugins){
  const module = await import(plugin.name) 
  await ctx.plugin(module.default)
}

ctx.pluginManager.registerPlugin()
console.log(ctx.agentLoop.chat('你好'))

// 注册插件，监听 hello 事件。
await ctx.plugin((ctx: Context) => {
  ctx.on('hello', (name) => {
    console.log(`Hello, ${name}!`)
  })
})

// 触发事件。
ctx.emit('hello', 'Cordis')

// 释放插件和事件监听。
await ctx.fiber.dispose()