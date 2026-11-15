/**
 * 提供应用启动入口：读取插件配置，按顺序动态导入并注册插件。
 * 返回仍然存活的 Cordis 上下文，生命周期由 CLI 等调用方负责结束。
 * @author VelinX
 * @date 2026-10-23
 */
import { Context } from '@deepseek-ai/cordis'
import { readDesktopPlugins } from './profile.ts'

import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// 声明自定义事件及其参数类型。
declare module '@deepseek-ai/cordis' {
  /** 应用启动示例使用的事件类型。 */
  interface Events {
    /**
     * 通知监听器输出问候信息。
     * @param name 问候对象的名称。
     * @returns 无返回值。
     */
    hello(name: string): void
  }
}


/**
 * 加载固定 bundle 配置并启动其中的插件。
 * @param appName 调用方的应用标识；当前版本尚未按该标识选择不同配置。
 * @returns 已加载服务的上下文，调用方须在使用结束后释放 ctx.fiber。
 * @throws 配置读取、模块解析或插件初始化失败时抛出错误。
 */
export default async function boot(appName: string): Promise<Context> {

  const patchPath = resolve('./package/bundle/cordis.patch.yml')
  const desktopPlugins = readDesktopPlugins(patchPath)
  // 以 bundle/package.json 为起点查找插件。
  const bundleRequire = createRequire(
    join(dirname(patchPath), 'package.json')
  )

  const ctx = new Context()

  for (const plugin of desktopPlugins) {
    if (appName === 'cli' && ['qq-tool', 'qq-tool/conversation', 'agent-personality'].includes(plugin.name)) continue
    // QQ 的身份卡由动态人格插件维护，避免旧 persona 重复注入同一份 SystemPrompt。
    if (appName === 'qq' && plugin.name === 'persona') continue


    if (!plugin.required) {
      continue
    }
    const modulePath = bundleRequire.resolve(plugin.name)
    const module = await import(pathToFileURL(modulePath).href)

    //注册插件
    await ctx.plugin(module.default, plugin.config)
    // const module = await import(plugin.name)
    // await ctx.plugin(module.default)
  }

  ctx.pluginManager.registerPlugin()

  return ctx
}

