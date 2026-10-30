# VelinXAG

基于 DSH 使用的 `@deepseek-ai/cordis` 插件框架，演示服务注册、生命周期管理和模型对话。


# v0.0.3
实现session落盘

## 启动

在根目录 `.env` 中配置 `OPENAI_API_URL`、`OPENAI_API_KEY`、`OPENAI_MODEL`和`SystemPrompt`，然后执行：

```powershell
pnpm install
pnpm startTest
```

## 进度

### 核心搭建
agent-loop是核心循环

```ts
const agent: Agent = {
  session: session,
  status: 'idle',
  think: 'low',
  sessionId:sessionId 
}
```
- true
    - (session)落盘
    - perstep注册监听
        - 历史(session)组装器
        - 提示词组装器
        - 'agent/pre-step'
        - 压缩（剪枝）
    - 工具组装器及调用
    - (session)落盘
- turnend注册监听







