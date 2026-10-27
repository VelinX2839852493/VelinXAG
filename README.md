# VelinXAG

基于 DSH 使用的 `@deepseek-ai/cordis` 插件框架，演示服务注册、生命周期管理和模型对话。


# v0.0.1
实现基础的搭建，包括loop的循环，组装器和监听器

实现了基础使用，基本实现不动核心情况下注入外部插件影响上下文

未实现落盘功能，单次启动关闭丢失历史

## 启动

在根目录 `.env` 中配置 `OPENAI_API_URL`、`OPENAI_API_KEY`、`OPENAI_MODEL`和`SystemPrompt`，然后执行：

```powershell
pnpm install
pnpm startTest
```

## 进度

### 核心搭建
agent-loop是核心循环

- perstep注册监听
    - 历史(session)组装器
    - 提示词组装器
    - 压缩（剪枝）
- 工具组装器及调用
- turnend注册监听







