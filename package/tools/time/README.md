# time

注册 `get_current_time` 工具，查询北京时间。

工具返回 `Message`：`role` 为 `tool`，`content` 为包含 `time` 的 JSON 字符串。对话循环负责补充实际的 `tool_call_id`。
