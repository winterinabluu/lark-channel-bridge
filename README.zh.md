<div align="center">
  <h1>lark-channel-bridge</h1>
  <p>把飞书 / Lark 会话连接到本机 Claude Code 和 Codex CLI。</p>
</div>

<p align="center">
  <a href="https://github.com/winterinabluu/lark-channel-bridge/actions/workflows/ci.yml?query=branch%3Acodex-independent">
    <img alt="CI" src="https://github.com/winterinabluu/lark-channel-bridge/actions/workflows/ci.yml/badge.svg?branch=codex-independent">
  </a>
  <a href="./LICENSE">
    <img alt="许可证" src="https://img.shields.io/github/license/winterinabluu/lark-channel-bridge">
  </a>
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-%3E%3D20.12.0-339933?logo=node.js&logoColor=white">
  <img alt="支持平台" src="https://img.shields.io/badge/Platforms-Windows%20%7C%20macOS%20%7C%20Linux-6B7280">
</p>

<div align="center">

[English](./README.md) | **简体中文**

</div>

## 简介

该分支将飞书 / Lark 消息交给本机运行的编程助手处理。项目基于 [lark-coding-agent-bridge](https://github.com/zarazhangrui/lark-coding-agent-bridge)，并保留原项目的 MIT 许可证。

`codex-independent` 分支增加了附件生命周期管理、持久队列、按聊天模型路由、独立 Codex 部署和只读静态调试模式。**当前不发布 npm 包，请从源码安装。**

## 功能特性

- **聊天调用本机 agent**：私聊 bot，或在群里 @bot，把任务交给 Claude Code / Codex CLI。
- **流式回复**：在同一张卡片中更新回答和工具活动，也可单独发送过程消息。
- **独立会话**：聊天、话题和支持的云文档评论各自维护会话。
- **持久队列**：消息先落盘再处理，重启去重，中断任务不自动重跑。
- **附件处理**：内容去重、运行期间保护活动文件、明确记录失败材料，并在提示中保留原始文件名。
- **Profile 与工作区**：隔离凭据、会话、日志和项目目录。
- **模型路由**：按聊天选择模型和推理参数，不影响其他聊天的默认值。
- **静态调试**：在只读沙箱中读取受限证据，额外证据根目录由配置明确指定。
- **跨平台服务**：通过 launchd、systemd 或 Windows 任务计划运行 per-profile service。

## 快速开始

### 环境要求

- Node.js **20.12.0 或更高版本**，以及 Corepack。
- 至少安装并登录一个 agent：`claude` 或 `codex`。
- 一个飞书 / Lark **PersonalAgent** 应用，首次启动向导可以帮助创建和绑定。

### 从源码安装

```bash
git clone --branch codex-independent --single-branch https://github.com/winterinabluu/lark-channel-bridge.git
cd lark-channel-bridge
corepack enable
pnpm install --frozen-lockfile
pnpm build
```

### 启动 bridge

```bash
node bin/lark-channel-bridge.mjs run
```

用飞书 / Lark 扫码，然后选择或创建 PersonalAgent 应用。已有应用可以直接传入 App ID：

```bash
node bin/lark-channel-bridge.mjs run --app-id cli_xxx
# Lark 国际版
node bin/lark-channel-bridge.mjs run --app-id cli_xxx --tenant lark
```

配置保存在 `~/.lark-channel`。启动时不必先选项目，之后可以在聊天中通过 `/cd <path>` 切换工作目录。

### 后台运行

```bash
node bin/lark-channel-bridge.mjs start
node bin/lark-channel-bridge.mjs status
node bin/lark-channel-bridge.mjs stop
```

per-profile service 会记录当前 checkout 中的 CLI 路径，请保留该目录。Windows 使用 `.cmd` 启动器，macOS 使用 launchd，Linux 使用 systemd。

分别运行 Claude 和 Codex：

```bash
node bin/lark-channel-bridge.mjs start --profile claude --agent claude
node bin/lark-channel-bridge.mjs start --profile codex --agent codex
```

## Windows 独立 Codex 部署

专用 PowerShell 脚本把运行数据保存在当前 checkout 内，不修改已有 bot。配置时会隐藏输入 App Secret。

```powershell
pnpm bot:configure -- -AppId "cli_xxx"
pnpm bot:start
pnpm bot:stop
```

默认模型为 `gpt-6.1-sol`。只按聊天覆盖指定模型；模型是否可用以及供应商凭据取决于本机 Codex 配置。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `/new`, `/reset` | 重置当前会话 |
| `/cd <path>` | 切换工作目录并重置会话 |
| `/ws list`, `/ws save <name>`, `/ws use <name>` | 管理命名工作区 |
| `/resume` | 恢复兼容的历史会话 |
| `/status` | 查看 profile、agent、工作目录和运行状态 |
| `/stop` | 中断当前任务 |
| `/timeout [N\|off\|default]` | 配置空闲看门狗 |
| `/doctor [描述]` | 执行低敏诊断 |

访问管理命令仍仅限 owner/admin：`/invite user`、`/remove user`、`/invite group`、`/remove group` 和 `/invite all group`。云文档评论按文档权限生效：能在支持的文档里评论并 @bot 的人可以触发回复。

## 模型路由与静态调试

下面只是 profile 字段片段，不要整段覆盖配置文件：

```json
{
  "preferences": {
    "model": "gpt-6.1-sol",
    "chatModels": {
      "oc_xxx": "deepseek-v4.1-flash"
    },
    "chatModelOptions": {
      "oc_xxx": {
        "executionPolicy": "static-debug",
        "staticDebugRoots": ["D:/Evidence"]
      }
    }
  }
}
```

`staticDebugRoots` 最多接受 16 个绝对路径。默认证据范围只有当前工作目录和 profile 附件目录。配置目录在使用前解析为真实路径，并纳入会话指纹。

## 安全与数据边界

- 普通 profile 默认给予 agent 完整权限。可以修改 profile 的 `permissions` 字段收紧：

  ```json
  {
    "permissions": {
      "defaultAccess": "full",
      "maxAccess": "full"
    }
  }
  ```

  按需改为 `workspace` 或 `read-only`。旧版 `sandbox` 设置会迁移为统一的权限配置。`workspaces.default` 只决定工作目录，不是文件系统沙箱。

- 静态调试始终强制 `read-only`，即使 profile 允许写入。静态文件工具声明只读 MCP 注释，并限制目录、大小、行数、输出和执行时间。它只限制 agent 可用工具，不能隔离同用户账户下的恶意进程。
- 会中提问使用与私聊相同的访问名单：应用 owner、管理员和允许私聊的用户可以 @bot 提问；发送者无法识别会被拒绝。会议相关运行统一只读，只有应用 owner 和管理员可以通过 @bot stop 或 `/meeting` 宿主命令中断任务。
- 附件大小限制仍在下载完成后执行，因此不是网络或磁盘写入的硬上限。
- 持久队列可能把消息内容保存在本机。不要在聊天中发送凭据。本地运行目录已被 Git 忽略，遥测默认关闭。

## lark-cli 身份策略

当前 profile 的 lark-cli 目录为 `~/.lark-channel/profiles/<profile>/lark-cli`。默认 `bot-only` 策略不访问个人资源；完成显式用户授权后，owner/admin 可以把当前 profile 切到 `user-default`。

## 文档

- [独立部署记录](./docs/LOCAL-CODEX.md)
- [独立 Codex 设计](./docs/specs/2026-11-04-independent-codex-bot.md)
- [静态调试资源保护](./docs/specs/2026-11-06-debug-resource-guard.md)
- [事故复盘](./docs/reviews/2026-11-06-static-debug-remediation.md)
- [CI 工作流](./.github/workflows/ci.yml)

Profile 维护命令包括 `profile create`、`profile list`、`profile use` 和 `profile remove`。永久删除需要 `--purge --yes`。`profile export` 默认脱敏，只有显式传入 `--include-secrets --yes` 才会导出敏感配置。

## 开发与贡献

CI 在 Windows、macOS 和 Ubuntu 上使用 Node 20 执行检查。提交 PR 前请控制改动范围，并运行：

```bash
pnpm test
pnpm typecheck
pnpm build
```

不要提交运行配置、凭据、个人路径或内部标识。通过 [GitHub Issues](https://github.com/winterinabluu/lark-channel-bridge/issues) 反馈问题，通过 [Pull Requests](https://github.com/winterinabluu/lark-channel-bridge/pulls) 提交改动。

## 许可证

本项目采用 [MIT 许可证](./LICENSE)，版权归 2026 Lark Channel Bridge contributors 所有。原项目声明保留在许可证和项目历史中。