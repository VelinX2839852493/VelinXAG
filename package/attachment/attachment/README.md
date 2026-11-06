# attachment

定义通过 `ctx.attachments` 调用的图片附件服务。`src/type.ts` 仅保留 `AttachmentStore` 接口，消息直接沿用原项目的 `Message['content']`，包括字符串及 `text/image_url` 内容数组。

| 方法 | 输入 | 返回 |
| --- | --- | --- |
| `saveImage` | 图片 URL 或 data URL | 已保存图片的绝对路径 |
| `admitPromptContent` | 原项目的消息内容 | 将图片地址替换为保存引用后的消息内容 |
| `readImageRequest` | `saveImage` 返回的图片绝对路径 | 模型可接收的图片 data URL |

插件监听 `agent/pre-message`，有图片时调用 `admitPromptContent(payload.content)`，将结果写回 `payload.content`，之后由 AgentLoop 保存消息。纯文字直接通过。

`admitPromptContent` 按消息顺序逐张调用 `saveImage`，返回新的内容数组，文字保持原样，图片的 `image_url.url` 替换为保存后的绝对路径。输入内容不会被修改。任一图片保存失败时，整个调用拒绝，事件回调不会写回部分结果；此前已保存的图片文件会保留。

## 保存图片

`saveImage(url)` 使用 Sharp 读取图片，自动应用 EXIF 方向并转为 sRGB。参考 DSH 的缩放方式，将总像素控制在 `2048×2048` 以内、长边控制在 `8192` 像素以内，保持比例且不放大小图；输入最多支持 6400 万像素。

透明图片保存为 WebP，其他图片保存为 JPEG，质量固定为 85。输出默认去除元数据，以输出字节的 SHA-256 命名，保存在相对进程工作目录的 `data/attachments` 下，返回绝对路径。重复保存相同输出使用相同路径。

该实现只保留 DSH 的基本缩放和格式选择，没有加入编码质量阶梯、字节目标或请求版本缓存。动画图片仅读取首帧。

## 读取图片

`readImageRequest(ref)` 读取 `saveImage` 返回的本地路径，按保存时的 `.webp` 或 `.jpg` 扩展名选择媒体类型，将原文件字节编码为 Base64，返回可放入 `image_url.url` 的 data URL。该方法不会再次缩放或写入文件，读取失败直接抛错。

插件监听 `agent/pre-step`，默认所有图片地址均为已保存的本地路径，直接调用 `readImageRequest` 转为 data URL，不检查地址类型。转换时创建本次请求的消息副本，历史消息继续保留本地路径。

三个服务方法及两个事件回调均已实现，使用时还需将插件加入启动清单，并安排图片转换回调在压缩回调之后执行。本地文件路径暂不能作为 `saveImage` 的输入；该方法支持图片 URL 和 data URL。
