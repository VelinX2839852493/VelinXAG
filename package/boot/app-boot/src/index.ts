import { Context } from '@deepseek-ai/cordis'
import { readDesktopPlugins } from './profile.ts'



// 声明自定义事件及其参数类型。
declare module '@deepseek-ai/cordis' {
  interface Events {
    hello(name: string): void
  }
}


export default async function boot(appName: string): Promise<Context> {
  const desktopPlugins = readDesktopPlugins('./package/bundle/cordis.patch.yml')

  const ctx = new Context()

  for (const plugin of desktopPlugins) {
    const module = await import(plugin.name)
    await ctx.plugin(module.default)
  }

  ctx.pluginManager.registerPlugin()

  // // 释放插件和事件监听。
  // await ctx.fiber.dispose()

  return ctx
}

