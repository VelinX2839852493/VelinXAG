# settings

本地 JSON 配置文件插件，统一通过 `ctx.settings` 保存和读取 URL、模型名、Key 等配置。
接口放在 `src/type.ts`，具体文件读写和服务注册放在 `src/index.ts`，使用一个包。
应用启动时由 bundle 在 LLM 之前加载，LLM 通过 `ctx.settings.get('llm')` 读取配置。
本插件不读取环境变量，也不自动迁移已有配置。

| 接口 | 作用 |
| --- | --- |
| `get(name)` | 读取配置副本，未配置返回 `undefined` |
| `set(name, value)` | 保存一项或一整组 JSON 配置并持久化 |
| `unset(name)` | 删除配置并持久化 |

`ConfigValue` 支持字符串、数字、布尔值、`null`、数组及嵌套对象，空字符串也是合法配置值。
插件只负责存储，不校验某个模型服务需要哪些字段；具体业务在读取配置后校验。

## 文件位置

可选的 `path` 指定 JSON 文件路径，默认 `data/settings/settings.json`。
相对路径以进程工作目录为基准。导入包不创建文件，挂载时才加载；文件缺失时创建父目录和 `{}` 空文件。
没有默认 URL、模型名或密钥。默认路径已受仓库的 `data/` 忽略规则保护；自定义位置的私有文件需自行加入忽略规则。

## 配置结构示例

以下是用户填写配置后的结构示例，程序首次创建的文件仍然是 `{}`：

```json
{
  "llm": {
    "apiUrl": "https://example.com/v1/chat/completions",
    "model": "your-model",
    "apiKey": "your-api-key"
  }
}
```

## 启动接入

`package/bundle/cordis.patch.yml` 只配置插件及存储路径：

```yaml
- id: settings
  name: settings
  required: true
  config:
    path: ./data/settings/settings.json
```

URL、模型名和 Key 由用户填写在 JSON 文件的 `llm` 分组里，不写进 bundle。
手工修改文件后重启应用；通过 `ctx.settings.set('llm', value)` 修改后，LLM 下一次请求使用新值。

## 独立使用示例

以下示例展示独立挂载及读写方式：

```ts
import { Context } from '@deepseek-ai/cordis'
import Settings from 'settings'

const ctx = new Context()
await ctx.plugin(Settings, {
  path: './data/settings/settings.json',
})

ctx.settings.set('llm', {
  apiUrl: 'https://example.com/v1/chat/completions',
  model: 'your-model',
  apiKey: 'your-api-key',
})
const llm = ctx.settings.get('llm')
ctx.settings.unset('llm')

await ctx.fiber.dispose()
```

JSON 文件顶层为对象，属性名是配置名，没有配置时使用 `{}`。
加载及写入时校验 JSON 值；非法 JSON、空配置名、不支持的值或循环引用会报错，错误不会输出配置正文。

业务插件声明 `static inject = ['settings']` 后，通过 `this.ctx.settings.get('llm')` 读取配置。
挂载配置插件时传入的 `path` 只指定存储位置，业务配置统一由 `ctx.settings` 读写。

`get` 返回已加载快照的副本，`set` 也保存传入值的副本，避免对象修改绕过文件写入。
`set/unset` 同步写盘成功后更新内存。
手工编辑文件后重新挂载插件或重启调用方。此版本用于单进程，不包含文件监听和跨进程写入协调。
