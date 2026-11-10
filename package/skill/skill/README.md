# skill

提供 `ctx.skills` 服务，接口在 `src/type.ts`，由 `SkillServiceImpl` 实现。

技能根目录固定在 `src/index.ts` 的 `SKILL_ROOT`，当前为 `C:\Users\28398\.codex\skills`，直接复用本机 Codex 技能文件夹。该目录须存在。

只发现直接子目录里的 `SKILL.md`，不递归、不扫描其他用户目录，也不会扫描 `.system` 内的嵌套技能。文件以 YAML frontmatter 开始：

```markdown
---
name: code-review
description: 审查代码变更中的缺陷和遗漏
---

这里编写具体执行指令。
```

`name` 必须为小写字母、数字和单个连字符分隔的名称，`description` 必须为非空文本。格式无效或名称重复会使插件初始化失败，错误包含文件路径或技能名称。

- `list()` 返回启动时读取的名称和描述。
- `get(name)` 重新读取当前正文，返回名称、描述、正文和资源目录；未知名称返回 `undefined`。

新增、删除技能或修改元数据后重启应用。正文编辑在下次调用时生效。目录内的 references、scripts 等资源按需由其他工具读取或执行。
