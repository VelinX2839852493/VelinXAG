# bundle 配置目录

保存与启动代码分离的插件列表。当前目录没有 `package.json`，属于配置目录，尚不是独立 npm 包。

`cordis.patch.yml` 使用 `insert` 列表，依次提供插件管理器、LLM 和 AgentLoop：

```yaml
- insert:
    - id: plugin-manager
      name: plugin-manager
    - id: chat-completions-llm
      name: llm
    - id: agent-loop-service
      name: agent-loop
```

`app-boot` 读取该文件并按顺序注册插件。`name` 对应已安装的包名，`id` 标识配置行。
当前只支持插入列表，不包含完整的 DSH 补丁合并语义。
