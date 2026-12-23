# 独立 Codex 飞书机器人：本地改进版

## 状态与更新核对（2026-12-23）

代码目录：已脱敏；分支：codex-independent。静态安全与打包提交已推送；未发布 npm，未注册新的开机自启。历史连接与离线验收记录见下文，真实用户消息与模型输出仍以最新人工验收为准。

旧安装是 lark-channel-bridge 0.7.0。npm 稳定版为 0.7.1，发布于 2026-09-01，依据 npm view lark-channel-bridge version dist-tags time repository --json。新版本使用上游 0.7.1 / commit 589868119ce9a0a860aaf4936b5f9bac14e72681。

SDK 沿用上游 lockfile 的 @larksuite/channel 0.6.0；CardKit 业务错误现在由包内 rawClient 响应守卫处理，不再依赖 patches/ 或安装时重放。没有发布或升级全局 npm 包。

## 已实现

- 附件去重计预算，活动租约保护跨任务材料；容量清理、有效 TTL、周期 GC 与失败临时文件清理。
- 下载失败保留拒收记录与文件名；请求模型和已读/未读材料回执，重复图片参数去重。
- 默认请求 gpt-6.1-sol，preferences.chatModels 按服务端群 ID 覆盖为 deepseek-v4.1-flash 或其他有效模型 ID；不静默退回默认。
- model/provider 纳入 Codex 会话指纹；同一群切换模型，不混用兼容性不同的会话。
- 持久入队先落盘再确认，区分 queued/running；重启仅恢复未开始材料，已开始任务提示中断且不自动重跑。过期材料提示重发，积压、ID 记录和日志体积有上限。
- 同进程重连移交队列所有权；排队有接收表情。
- 独立后台入口、日志、PID 登记、崩溃退避和私有锁清理；保留存活或新鲜不确定的锁。
- worker 使用专用 codex-feishu-worker.mjs 名称，避免旧 Claude 脚本匹配。停止先用私有 IPC，强停复核 PID、入口和创建时间，不按进程名全局终止。
- 继承现有 Codex 配置与技能，固定请求 model/provider，保留规则文件。
- 新凭据隐藏输入并经 stdin 配置；新 runtime 目录只授权当前用户、SYSTEM、Administrators。未复制旧机器人密钥和飞书用户 token。
- 保留上游 Codex 的独立最终消息路径：进度流失败仍发最终答案，不重复发送 Claude 的第二次补发逻辑。
- 日志递归深度/循环保护、凭据字段脱敏；debug 提示要求区分证据、候选原因、修改和实际验证。

## 连接新应用

先创建新的飞书应用并启用机器人能力。提供 App ID 即可，App Secret 保留本机，不贴群或聊天。

```powershell
& "<absolute-path>" -AppId "<your-app-id>_WITH_NEW_ID"
```

脚本隐藏询问 Secret，创建新 runtime，不启动机器人，不复用旧 App ID。启动和停止只使用专用入口：

```powershell
& "<absolute-path>"
& "<absolute-path>"
```

不要用旧 lcb_oneshot_restart 任务控制新机器人，也不要照上游 README 的全局命令安装/启动本版。

默认 personal/owner 访问控制，普通群需 @。debug 群若要连发截图/日志而不逐条 @，接入时设置该群 chatRequireMention，并核对接收群全部消息的权限。不要无意把可写权限开放给所有群成员。

## 指定群模型

把机器人拉进目标群并 @ 一次，可从它自己的结构化日志取得群 ID。停止新机器人后设置：

```powershell
node "<absolute-path>" <your-chat-id> deepseek-v4.1-flash
```

工作区绑定沿用 /cd 或 /ws。模型切换不会自动合并不同模型的历史上下文。桥接会话绑定、队列与日志在新 runtime 内独立；原生 CLI 会话仍使用共享 Codex home。

## 目录

- runtime/config.json：私有新机器人配置。
- runtime/profiles/codex/app-secret.txt：新密钥。
- runtime/profiles/codex/pending-queue.json：持久队列/中断记录。
- runtime/profiles/codex/logs/：结构化日志。
- runtime/supervisor-YYYY-MM-DD.log：后台日志。
- scripts/：本机配置、启动、停止、维护。
- patches/：固定版本 SDK 补丁。

runtime、工作区和测试产物不进入 Git，package 标记 private。

## 未完成/真实联调范围

1. 新应用凭据校验、机器人身份读取及长连接已通过；事件消息投递、owner 触发权限、群路由、真实图片/日志和模型输出仍待用户消息验收。
2. GPT/DeepSeek 图片能力目前只有本机模型目录声明；真实响应、工具调用、连续对话需要测试。回执只称“请求模型”，不把模型自称当作服务端确认。
3. SDK 没有下载硬字节限额参数，25 MiB 是下载后的模型材料限额，不是网络/磁盘写入硬上限。
4. 尚无工具/任务最长时限，默认不短时硬杀长分析。真实 Codex 子工具停止、修改恢复需要联调，取消不等于回滚。
5. 尚无跨机器人修改同一工程的互斥；优先分开工作区或检出，P4 freshness 仍必须执行。
6. 使用 bot-only 并暂跳过 lark-cli 预检；文档/日历等高级身份、权限和源配置未验收。
7. 全量测试中的六项上游失败依赖 POSIX 假程序或 macOS UID；未修改上游源码的对照同样失败，记录在 test-results/baseline-platform.json。Windows 适用测试单独记录，不掩盖全量失败。

后台进程已启动不代表飞书已连接；发送成功不等于群成员已读。针对 debug，应记录已读材料、事实证据、根因候选、验证动作、修改文件与实际结果。

## 本轮验证结果

- Windows 适用测试：706/706 通过，0 失败，109 个文件。
- 全量此前为 703 通过、6 失败；这六项在未改动上游源码的对照中同样失败，明确保留记录，没有假称全量绿色。
- 类型检查、前端及 CLI 构建、Node/PowerShell 脚本语法、git diff --check 通过。
- 新 worker --version 返回 0.7.1，未配置时明确拒绝启动连接。
- 旧配置、旧 bridge、旧 SDK 三个 SHA-256 与开工前一致，旧 <pid> 仍运行。
- 真飞书、真模型、实际权限和子工具联调仍未执行。

## 新应用接入记录（2026-11-04，Asia/Shanghai）

- 新 App ID：<your-app-id>；机器人：示例 Codex Bot。未在文档、测试或源配置中抄录 Secret。
- tenant token 请求与 bot info 请求业务 code 均为 0；token 仅保留在请求内存，没有打印。
- 19:27:53 飞书长连接重新建立，Codex CLI worker <pid>。此状态仅证明连接与监听，不代表真实模型推理通过。
- 新 runtime 及 Secret 文件 ACL 仅为当前用户、SYSTEM、Administrators；配置及凭据均被 Git 忽略。
- 派生 lark-cli file provider 已修复：仅在投射配置中改成单文件/singleValue，根配置仍保留 bridge 目录引用；bind 成功，config show 解析到新 App ID。高级 API 权限仍待验收。
- 修复 PowerShell 7 ConvertFrom-Json 自动日期转换造成停止入口误报 8 小时时差；UTC 回归校验、只停止新实例和重新连接均已通过。
- 最新相关回归：投射配置 2 个 + 独立后台 3 个，共 5/5 通过；类型检查和构建通过。
- 旧机器人仍为 <pid>，旧配置 SHA-256 与开工前一致。未注册新机器人的开机自启。
- 下一步：用户给示例 Codex Bot私聊发送测试消息，随后发送截图/日志并指定 DeepSeek 目标群。
- Secret 曾经由用户发入聊天，建议在飞书后台重置并同步更新本机，后续不要在聊天里发送。

## 指定 debug 群配置（2026-11-05）

- 飞书 API 核对群名：X6 对话 DEBUG · 示例 Codex Bot；群 ID：<your-chat-id>。未依据截图里的指令自动操作，只核对用户要求的目标群。
- preferences.chatModels：该群为 deepseek-v4.1-flash，其他会话默认 gpt-6.1-sol 不变。
- preferences.chatModelOptions：reasoningEffort=max，contextWindow=1048576（1024 × 1024 tokens）。参数贯穿配置、run policy、executor、adapter 和 CLI 的 -c model_reasoning_effort / model_context_window；不修改全局 Codex config.toml。
- 此群 access.chatRequireMention=false；全局 requireMentionInGroup=true 保留。该群加入 allowedChats。实际应用 metadata 中 im:message.group_msg 已存在，无需新增平台权限。
- 此群工作区绑定 <absolute-path>；仅修改新桥接的群绑定，未读取或改写工程源文件和旧机器人配置。
- 本地模型目录显示 deepseek-v4.1-flash 最大上下文 1048576，支持 max。目录声明不代替网关实际调用验证，1024K 是窗口配置而非承诺每次请求用满窗口。
- 改动前队列为空，独立停止/重建/启动新机器人；14:23:29 +08:00 重新建立长连接，worker <pid>。旧 worker <pid> 保持运行，旧配置 hash 不变。
- 相关失败先复现后修复；完整 Windows 适用测试 710/710 通过，109 个文件，类型检查与构建通过。
- 真实该群 DeepSeek 回复、普通非 @ 消息及实际网关 max/上下文请求仍需下一条用户消息观察验证。

## 2026-11-06：禁止 debug 群自行启动引擎

### 根因与止损

- 实际 Codex 会话 <session-id> 在 12:08:35 +08:00 启动 UnrealEditor-Cmd.exe，执行 x6_dump_dialogue_stage.py / unreal.load_asset。进程工作集约 8.2 GiB。
- 验证父链：UE → pwsh → 本群 Codex → 新 bot。停止 bot 后 UE/pwsh 残留，说明只终止 CLI 不等于终止子工具。
- 已仅停止有 PID/创建时间/脚本/父链证据的机器人残留；未全局关闭 UnrealEditor 或用户编辑器。

### 当前限制（只对本 debug 群）

- executionPolicy=static-debug，DeepSeek/max/1024K 不变；普通 GPT 会话和旧 Claude bot 不变。
- 不向模型提供任意 shell、node_repl、UE MCP、电脑控制、spawn/subagent、插件工具。关闭当前 run 的 shell_tool/plugins/apps/multi_agent，使用新私有 static-codex-home（只保留模型服务配置、无继承 MCP/插件），只加受限 static_debug_files。
- 可以直接看上传截图、读日志/源码/配置/已有导出、字面量搜索、查看文件大小/日期。uasset/umap 只读文件信息，不反序列化或加载资源。
- 日志读取最大 64 MiB文件、1000行/256 KiB输出；搜索固定可信 rg 可执行文件、10秒/256 KiB输出、8 MiB单文件。参数不是可执行命令。
- 本群现在不自动执行修复脚本或工程修改，改为给补丁/验证步骤；若需要具体运行或引擎读取，用户需在主聊天单独授权后进行有限操作，不让模型自行放开。
- 旧会话保留归档；策略加入 session fingerprint，避免继续旧的自动加载计划。
- 取消 Codex run 先捕获自己后代，再逐一重核创建时间/父 PID/可执行程序，结束受控进程树；假任务验证不影响无关进程。

### 验证边界

- 先尝试 PreToolUse hook：CLI 0.147.0 配置能被列出，但离线运行没有可靠执行，所以最终不使用它、不宣称有效拦截。
- 最终离线本地 Responses fixture：受限 read_text 成功返回日志，故意返回 shell_command 时路由拒绝，假重脚本未执行；没有真实模型/UE 调用。
- 这是工具能力收缩，不是恶意模型和同用户进程的操作系统安全边界。现在未证明真实 DeepSeek 新一轮输出，应由用户在群里重发材料测试。

静态模式独立 home：runtime/profiles/codex/static-codex-home/config.toml，凭据 ACL 私有且不打印；codex mcp list 显示无继承 MCP。普通群仍使用原 home，不改动桌面全局配置。受限文件工具可读取明确根目录内的X6技能材料，避免为学习技能而自动执行UE。离线假模型验证日志读取成功、shell请求不支持且假脚本未执行。

最终验收：713/713 Windows适用测试通过；2026-11-06 12:48:03 +08:00新bot重连（<pid>），静态模式已配置。事故记录见 docs/reviews/2026-11-06-static-debug-remediation.md。
## 2026-12-21：静态只读与目录收敛

- static-debug 在运行策略和 Codex CLI 参数两层都强制 read-only；即使 profile 配置 full/full 也不能提升本次运行权限。静态 MCP 工具显式声明 readOnlyHint，避免只读沙箱把证据读取误判为需要审批。
- chatModelOptions.staticDebugRoots 可配置最多 16 个额外绝对路径。默认只开放当前工作目录和 profile 附件目录，不再默认开放 Home 技能目录或任何固定个人工作区。
- 额外目录在启动运行时解析真实路径，目录不存在或无法解析会拒绝运行；允许目录会排序后纳入会话指纹，权限变化不会复用旧会话。
- 本文已移除真实 App/群 ID、机器路径、会话 UUID 和进程标识；历史 Secret 仍应按此前建议轮换。
