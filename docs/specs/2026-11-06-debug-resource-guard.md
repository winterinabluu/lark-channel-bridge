# Debug 资源操作保护：事故修复

证据：DeepSeek 于 2026-11-06 12:08:35 启动 UnrealEditor-Cmd.exe 执行 x6_dump_dialogue_stage.py / unreal.load_asset，工作集约 8.2 GiB；父链指向本群 Codex run。停止 Codex 后子工具仍残留。已核对 PID、创建时间、脚本及父链并仅停止机器人残留，不关闭用户手动编辑器。

本轮范围：只对 debug 群启用 static-debug 策略，维持 DeepSeek/max/1024K、日志源码截图分析与低成本验证编辑；UE 启动、UE API 资源加载、PIE/编译打包等必须另行具体授权。用 PreToolUse 守卫拒绝已知重操作，配合高优先级提示，不宣称是防恶意绕过的 OS 隔离。旧会话保留归档，策略加入会话指纹；资源保护策略不写进共享工程 AGENTS.md。

修复取消时 Windows 子进程残留：停止前保存已验证的进程树，逐个核对创建时间再结束机器人自己的后代，排除用户编辑器和其他会话。验证用本地假任务/假工具、无 UE 启动和无真实付费模型。安全限制无法证明实际生效时保持新 bot 停止并报告。

离线证据改变方案：CLI 0.147.0 的 PreToolUse 守卫发现但无可靠执行，不能作为实际拦截。最终取消该实现，采用 features.shell_tool=false + plugins/apps/multi_agent 关闭、继承 MCP逐一禁用，仅提供静态 evidence MCP。这个群暂时只提修改建议，不自动执行脚本或工程修改。模型/max/1024K保持不变，其他群不变。受限工具端路径边界/大小/超时约束，故意不反序列化 uasset。
## 2026-12-21 后续加固

- static-debug 的 read-only 同时由运行策略和最终 CLI 参数保证，不再只依赖工具菜单与提示词。
- 额外证据目录通过 chatModelOptions.staticDebugRoots 配置，仅接受绝对路径；默认目录仅为当前工作区与 profile 附件目录。配置目录纳入会话指纹，避免扩权后复用旧会话。
