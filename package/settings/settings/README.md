# settings

本地 JSON 配置文件插件，统一通过 `ctx.settings` 保存、读取和选择配置。每个顶层配置都是一个配置组，外层固定为 `active/profiles`，每个选项正文可以是任意 JSON 值。
接口放在 `src/type.ts`，具体文件读写和服务注册放在 `src/index.ts`，使用一个包。
应用启动时由 bundle 加载。配置的保存、列表及选择由 settings 管理；`agent-loop`、`approval` 和 `compaction` 等调用方读取当前配置，校验后将连接对象传给 LLM。
LLM 本身不依赖 settings，也不关心配置来自哪个存储。
本插件不读取环境变量，也不自动迁移已有配置。

| 接口 | 作用 |
| --- | --- |
| `get(name)` | 读取整个配置组的副本，未配置返回 `undefined` |
| `set(name, group)` | 校验并整体替换一个配置组，随后持久化；不合并字段 |
| `unset(name)` | 删除整个配置组并持久化 |
| `getSelectedOption(groupName)` | 读取 `profiles[active]` 的正文副本；配置组不存在时返回 `undefined` |
| `listOptions(groupName)` | 列出选项名称和选中状态，不返回配置正文；组不存在时抛错 |
| `selectOption(groupName, optionName)` | 选择组中的已有选项并持久化；组或选项不存在时抛错 |

配置组统一使用以下类型：

```ts
interface ConfigGroup {
  active: string
  profiles: Record<string, ConfigValue>
}
```

`ConfigValue` 支持字符串、数字、布尔值、`null`、数组及嵌套对象，空字符串也是合法的选项正文。只有一份配置时也使用相同结构，保存一个 `default` 选项即可。
settings 校验外层结构和选择关系，不解释 `apiUrl`、`model`、`apiKey` 等业务字段。具体业务在读取当前配置后校验所需字段。

## 文件位置

可选的 `path` 指定 JSON 文件路径，默认 `data/settings/settings.json`。
相对路径以进程工作目录为基准。导入包不创建文件，挂载时才加载；文件缺失时创建父目录和 `{}` 空文件。
没有默认 URL、模型名或密钥。默认路径已受仓库的 `data/` 忽略规则保护；自定义位置的私有文件需自行加入忽略规则。

## 配置结构示例

以下是用户填写配置后的结构示例，程序首次创建的文件仍然是 `{}`：

```json
{
  "llm": {
    "active": "first",
    "profiles": {
      "first": {
        "apiUrl": "https://example.com/v1/chat/completions",
        "model": "your-model",
        "apiKey": "your-api-key"
      }
    }
  },
  "theme": {
    "active": "dark",
    "profiles": {
      "dark": { "background": "#111", "fontSize": 14 },
      "light": { "background": "#fff", "fontSize": 16 }
    }
  },
  "retry": {
    "active": "default",
    "profiles": {
      "default": { "maxAttempts": 3 }
    }
  }
}
```

文件顶层可以是 `{}`，表示尚未配置任何组。每个已存在的组必须满足：

- 组名称和选项名称不能为空。
- `profiles` 是至少包含一个选项的对象。
- `active` 是非空字符串，并准确指向 `profiles` 自身保存的一个选项。
- 选项正文可以被 JSON 正确保存。

启动加载和 `set()` 使用同一套校验。缺少 `active/profiles`、没有选项或当前选择不存在都会报错，不自动选择第一项，也不自动转换旧的任意顶层 JSON 结构。

## 启动接入

`package/bundle/cordis.patch.yml` 只配置插件及存储路径：

```yaml
- id: settings
  name: settings
  required: true
  config:
    path: ./data/settings/settings.json
```

URL、模型名和 Key 由用户填写在 JSON 文件的 `llm.profiles` 中，`llm.active` 记录当前选择，不写进 bundle。
可以按名称保存多套配置，通过终端 `/llm 名称` 或 `ctx.settings.selectOption('llm', name)` 切换，其他配置保留。
已有配置组在加载或保存时保证结构有效。选择时检查目标是否存在，不校验 LLM 字段；目标不存在时会报错并保留原选择。外层调用方在发请求前通过 `parseLlmConnection` 校验连接字段，再传给 LLM。
手工修改文件后重启应用；通过服务修改后，外层下一次解析连接时使用新选择，正在处理的请求保留已传入的连接。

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
  active: 'first',
  profiles: {
    first: {
      apiUrl: 'https://example.com/v1/chat/completions',
      model: 'your-model',
      apiKey: 'your-api-key',
    },
  },
})
const llm = ctx.settings.get('llm')
const options = ctx.settings.listOptions('llm')
ctx.settings.selectOption('llm', 'first')
const selectedLlm = ctx.settings.getSelectedOption('llm')
ctx.settings.unset('llm')

await ctx.fiber.dispose()
```

JSON 文件顶层为对象，属性名是配置组名，没有配置时使用 `{}`。
加载及写入时校验配置组及其 JSON 正文；非法 JSON、无效配置组、不支持的值或循环引用会报错，错误不会输出配置正文。

`get('llm')` 返回包含 `active/profiles` 的原始配置副本，供编辑或保存配置使用。
需要读取配置的业务插件声明 `static inject = ['settings']` 后，通过 `this.ctx.settings.getSelectedOption('llm')` 取得当前选项，无需了解配置列表的存储结构。LLM 调用方完成读取和校验，LLM 服务只接收参数。
配置组不存在时，`getSelectedOption` 返回 `undefined`；已存在的组在加载和写入时保证选择有效。
挂载配置插件时传入的 `path` 只指定存储位置，业务配置统一由 `ctx.settings` 读写。

`get/getSelectedOption` 返回已加载快照的副本，`set` 也保存传入值的副本，避免对象修改绕过文件写入。
`set/unset` 同步写盘成功后更新内存。
手工编辑文件后重新挂载插件或重启调用方。此版本用于单进程，不包含文件监听和跨进程写入协调。
