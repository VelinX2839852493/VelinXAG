# tool-skill

依赖 `skills`、`agentTools` 和 `systemPrompt`，负责把技能服务接入模型，不执行目录扫描。

插件初始化时将技能名称、描述和调用规则通过 `appendSections()` 注入系统提示词；没有技能时不追加目录。正文不放入系统提示词。

注册 `skill` 工具，参数为 `{ "name": "code-review" }`。工具通过 `ctx.skills.get(name)` 返回正文及绝对资源目录，现有 agent-loop 保存工具结果，供下一步模型使用。

未知名称、无效参数和文件读取失败均作为工具错误文字返回。工具只按服务中已发现的名称查找，不接受任意文件路径。

在 bundle 中先加载 `skill`，并在工具和提示词服务可用后加载 `tool-skill`。新增技能后重启应用；本包不提供斜杠命令或文件监视。
