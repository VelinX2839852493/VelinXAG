# plugin-manager

插件管理器服务的最小骨架，注册为 `ctx.pluginManager`。

- `src/type.ts` 定义 `PluginManagerService`，供包内实现和上下文类型声明使用。
- 默认导出的 `PluginManagerServiceImpl` 继承 Cordis `Service` 并实现该接口。
- `registerPlugin(): void` 当前只输出“插件管理已启动”，不接收或注册插件。

实际插件加载由 `app-boot` 中的 `ctx.plugin()` 循环完成。本包尚未实现动态安装、卸载或插件状态维护。
