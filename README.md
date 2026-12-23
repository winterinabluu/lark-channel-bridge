<div align="center">
  <h1>lark-channel-bridge</h1>
  <p>Bridge Feishu / Lark with local Claude Code and Codex CLI.</p>
</div>

<p align="center">
  <a href="https://github.com/winterinabluu/lark-channel-bridge/actions/workflows/ci.yml?query=branch%3Acodex-independent">
    <img alt="CI" src="https://github.com/winterinabluu/lark-channel-bridge/actions/workflows/ci.yml/badge.svg?branch=codex-independent">
  </a>
  <a href="./LICENSE">
    <img alt="License" src="https://img.shields.io/github/license/winterinabluu/lark-channel-bridge">
  </a>
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-%3E%3D20.12.0-339933?logo=node.js&logoColor=white">
  <img alt="Platforms" src="https://img.shields.io/badge/Platforms-Windows%20%7C%20macOS%20%7C%20Linux-6B7280">
</p>

<div align="center">

**English** | [简体中文](./README.zh.md)

</div>

## Overview

This independent development branch connects Feishu / Lark conversations to coding agents running on your own machine. It is based on [lark-coding-agent-bridge](https://github.com/zarazhangrui/lark-coding-agent-bridge) and retains the original MIT license.

The `codex-independent` branch adds safer attachment lifetimes, durable queues, per-chat model routing, independent Codex deployment, and a read-only static debugging mode. **It is not currently published as an npm package; install it from source.**

## Features

- **Chat to local agents**: DM the bot or mention it in a group to run Claude Code or Codex CLI.
- **Streaming replies**: update answers and tool activity in one card, with optional process messages.
- **Isolated sessions**: keep separate sessions for chats, topics, and supported document comments.
- **Durable queues**: persist pending input, deduplicate restarts, and avoid automatically rerunning interrupted work.
- **Attachments**: deduplicate content, preserve active files during a run, collect failures explicitly, and retain original filenames in prompts.
- **Profiles and workspaces**: isolate credentials, sessions, logs, and project directories.
- **Model routing**: select a model and reasoning options per chat without changing the default for other chats.
- **Static debugging**: read bounded evidence with a read-only sandbox and explicitly configured evidence roots.
- **Cross-platform services**: run a per-profile service through launchd, systemd, or Windows Task Scheduler.

## Quick start

### Prerequisites

- Node.js **20.12.0 or later** and Corepack.
- At least one installed and signed-in agent: `claude` or `codex`.
- A Feishu / Lark **PersonalAgent** app. The first-run wizard can help create and bind one.

### Install from source

```bash
git clone --branch codex-independent --single-branch https://github.com/winterinabluu/lark-channel-bridge.git
cd lark-channel-bridge
corepack enable
pnpm install --frozen-lockfile
pnpm build
```

### Start the bridge

```bash
node bin/lark-channel-bridge.mjs run
```

Scan the QR code with Feishu / Lark, then select or create a PersonalAgent app. To use an existing app:

```bash
node bin/lark-channel-bridge.mjs run --app-id cli_xxx
# Lark global apps
node bin/lark-channel-bridge.mjs run --app-id cli_xxx --tenant lark
```

The wizard stores its configuration under `~/.lark-channel`. You can start without selecting a project and set one later with `/cd <path>` in chat.

### Background operation

```bash
node bin/lark-channel-bridge.mjs start
node bin/lark-channel-bridge.mjs status
node bin/lark-channel-bridge.mjs stop
```

A per-profile service records the CLI path in your checkout. Keep that checkout in place. The Windows launcher uses a `.cmd` file; macOS uses launchd and Linux uses systemd.

Run separate agents with independent profiles:

```bash
node bin/lark-channel-bridge.mjs start --profile claude --agent claude
node bin/lark-channel-bridge.mjs start --profile codex --agent codex
```

## Independent Codex deployment on Windows

The dedicated PowerShell deployment keeps its runtime inside this checkout and does not modify an existing bot. Configuration prompts hide the App Secret.

```powershell
pnpm bot:configure -- -AppId "cli_xxx"
pnpm bot:start
pnpm bot:stop
```

The default model is `gpt-6.1-sol`. Override it only for selected chats; model availability and provider credentials come from your local Codex configuration.

## Common commands

| Command | Purpose |
| --- | --- |
| `/new`, `/reset` | Reset the current session |
| `/cd <path>` | Change the working directory and reset the session |
| `/ws list`, `/ws save <name>`, `/ws use <name>` | Manage named workspaces |
| `/resume` | Resume a compatible session |
| `/status` | Show profile, agent, workspace, and runtime state |
| `/stop` | Interrupt the current run |
| `/timeout [N\|off\|default]` | Configure the idle watchdog |
| `/doctor [description]` | Run low-sensitivity diagnostics |

Access administration remains owner/admin-only: `/invite user`, `/remove user`, `/invite group`, `/remove group`, and `/invite all group`. Cloud-doc comments are document-scoped: anyone who can comment in a supported document and mention the bot can trigger a reply.

## Model routing and static debugging

Profile fields below are fragments, not complete configuration files:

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

`staticDebugRoots` accepts up to 16 absolute paths. The default evidence scope is only the current workspace and the profile's attachment directory. Configured paths are resolved to real paths before use and are included in the session fingerprint.

## Security and data boundaries

- Normal profiles default to full agent access. To reduce it, edit the profile's `permissions` field:

  ```json
  {
    "permissions": {
      "defaultAccess": "full",
      "maxAccess": "full"
    }
  }
  ```

  Use `workspace` or `read-only` where appropriate. legacy `sandbox` settings are migrated to canonical permissions. `workspaces.default` selects a working directory; it is not a filesystem sandbox.

- Static debugging always forces `read-only`, even when the profile allows writes. Its file tools declare read-only MCP annotations and enforce path, size, line-count, output, and timeout limits. This is capability reduction, not an OS security boundary against a malicious same-user process.
- In-meeting questions use the same access list as DMs. Only the app owner, admins, and users allowed to DM the bot may trigger runs; unidentified senders are rejected. Meeting-related runs are always read-only, and only the app owner and admins can stop them with `@bot stop` or the `/meeting` host commands.
- Attachment size policy is still enforced after download, so it is not a hard network or disk-write cap.
- Durable queues can persist message content locally. Do not send credentials in chat. Local runtime directories are ignored by Git; telemetry is disabled by default.

## lark-cli identity policy

Each profile has a profile-local lark-cli directory: `~/.lark-channel/profiles/<profile>/lark-cli`. The default `bot-only` preset does not access personal resources. After explicit user authorization, an owner/admin can select `user-default` for the current profile.

## Documentation

- [Independent deployment notes](./docs/LOCAL-CODEX.md)
- [Independent Codex design](./docs/specs/2026-11-04-independent-codex-bot.md)
- [Static debugging resource guard](./docs/specs/2026-11-06-debug-resource-guard.md)
- [Incident review](./docs/reviews/2026-11-06-static-debug-remediation.md)
- [CI workflow](./.github/workflows/ci.yml)

Profile maintenance commands include `profile create`, `profile list`, `profile use`, and `profile remove`. Permanent deletion requires `--purge --yes`. `profile export` redacts secrets by default; only `--include-secrets --yes` exports them explicitly.

## Development

CI runs Node 20 on Windows, macOS, and Ubuntu. Before opening a pull request, keep the change focused and run:

```bash
pnpm test
pnpm typecheck
pnpm build
```

Do not commit runtime configuration, credentials, personal paths, or internal identifiers. Use [GitHub Issues](https://github.com/winterinabluu/lark-channel-bridge/issues) for bugs and [Pull Requests](https://github.com/winterinabluu/lark-channel-bridge/pulls) for reviewed changes.

## License

[MIT](./LICENSE) © 2026 Lark Channel Bridge contributors. The upstream project notice is preserved in the license and project history.