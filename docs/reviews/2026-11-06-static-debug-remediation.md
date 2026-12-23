# DeepSeek debug 资源过载处理（2026-11-06）

实际原因：本群会话生成 unreal.load_asset 脚本并启动 UnrealEditor-Cmd 工程，含 Wwise 初始化。2026-11-06 12:08:35 +08:00 的 UE 进程工作集约 8.2 GiB，父链为 UE → pwsh → Codex → 新 bot。停止 bot 后 UE/pwsh 残留。

止损：先停止新bot，核对PID、创建时间、命令和父链，仅结束机器人自己的无界面UE和孤儿pwsh；未批量关闭编辑器。旧会话保留归档。

默认保护：只对本debug群启用static-debug，DeepSeek/max/1024K/免@保留。独立static-codex-home无继承执行MCP/插件，模型不再有shell/脚本/电脑控制/子agent能力，只用受限静态文件MCP和图片。uasset只读文件信息，不反序列化或引擎加载。工程修改改为提出补丁和验证步骤；实际执行或启动引擎需主聊天具体授权。未设置文本自动放行口令。

Windows取消run：先快照自己的后代，逐个复核PID创建时间/父PID/可执行程序再结束，避免遗留资源进程或杀无关编辑器。

验证：PreToolUse hook在本机不能可靠执行，最终未采用。真CLI+本地假Responses证明日志读取成功，模型请求shell_command时拒绝且假脚本未执行；私有工具菜单没有其他执行MCP。假进程树验证自己后代终止、无关进程存活。713/713 Windows适用测试、类型检查、构建通过。

2026-11-06 12:48:03 +08:00 新 bot 重连，未见 UnrealEditor 进程残留；旧 Claude 进程与配置 hash 未变。真实 DeepSeek 新一轮阅读回复待用户重发消息验收。这是能力收缩，不是 OS 级安全隔离。
