# app-boot

应用启动包，负责读取插件配置、动态导入插件并返回 Cordis 上下文。

## 对外入口

`boot(appName: string): Promise<Context>` 是默认导出。`appName` 是预留的应用标识，当前不会改变插件列表。

调用流程：

1. 从进程工作目录下的 `package/bundle/cordis.patch.yml` 读取配置。
2. `readDesktopPlugins(path)` 展开 YAML 各个 `insert` 列表。
3. 使用条目的 `name` 导入启动包依赖中的默认导出，并通过 `ctx.plugin(module.default, plugin.config)` 注册。
4. 调用插件管理器的启动提示方法，返回上下文。

调用方使用结束后必须执行 `await ctx.fiber.dispose()`；启动函数不会主动卸载服务。

## 配置边界

当前解析器只支持包含 `insert` 列表的 YAML，尚未实现 DSH 的覆盖、分组或补丁层组合。
`id` 标识配置条目，`name` 必须是已经声明并安装的 npm 包名；读取配置不会自动安装依赖。
可选的 `config` 对象仅传递插件初始化参数。`settings` 条目通过 `config.path` 指定存储文件；业务配置通过 `ctx.settings` 读取。
