# tool-image

独立注册 `read_image`，用于查看本地图片或浏览器生成的截图，不依赖 `tool-fs`，也不注册文本读写工具。

依赖 `agentTools`、`sandbox` 和 `attachments` 服务。包入口为 `src/index.ts`，插件配置仅包含可选的 `workspaceRoot`；默认目录与现有终端工具一致。

```json
{ "file_path": "shot.png" }
```

相对路径以工作目录为基准，也可传绝对路径。支持 `.png`、`.jpg`、`.jpeg`、`.webp` 和 `.gif`，源文件最多 50 MiB。

读取通过现有 `read-only` 沙箱完成，图片随后交给 `attachments.saveImage()` 解码、缩放并保存。工具结果包含文字说明及 `image_url` 图片引用；现有 `agent/pre-step` 附件回调会将引用转换为 data URL，下一次模型请求收到真实图片。历史消息保留本地引用，不写入 Base64。模型接口需要支持图片输入以及工具结果中的图片内容块。

参数错误、文件不存在、非图片内容或沙箱读取失败会返回错误文字，避免整轮对话因读图失败而退出。图片格式和像素限制沿用附件服务，不重复实现缩放或解码。

本包已加入 bundle 依赖和启动清单，启动应用后向模型提供 `read_image`。`tool-fs` 继续保持关闭，启用读图不会注册文本读写工具。

验证：`node --import=tsx --test package/attachment/tool-image/test/read-image.test.ts`。测试读取临时文件并运行真实附件转换；沙箱启动参数由本地桩记录，不验证 Windows ACL 隔离，也不调用外部模型。
