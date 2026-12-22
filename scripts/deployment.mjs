import { join, resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
export function deploymentPaths(root) {
  root = resolve(root);
  const home = join(root, 'runtime');
  return { root, home, configFile: join(home, 'config.json'), profileDir: join(home, 'profiles', 'codex'), entry: join(root, 'bin', 'codex-feishu-worker.mjs'), pidFile: join(home, 'supervisor.json'), stopFile: join(home, 'stop-request') };
}
export function buildBotConfig(root, options) {
  const defaultModel = options.defaultModel ?? 'gpt-6.1-sol';
  if (!/^cli_[a-zA-Z0-9]+$/.test(options.appId ?? ''))
    throw Error('Expected a new Feishu App ID (cli_...)');
  const p = deploymentPaths(root);
  return { schemaVersion: 2, activeProfile: 'codex', preferences: {}, secrets: { providers: { local: { source: 'file', path: p.profileDir } } }, profiles: { codex: { schemaVersion: 2, agentKind: 'codex', mode: 'personal', accounts: { app: { id: options.appId, secret: { source: 'file', provider: 'local', id: 'app-secret.txt' }, tenant: 'feishu' } }, preferences: { model: defaultModel, ...(defaultModel === 'glm-5.4' ? { defaultReasoningEffort: 'max' } : {}), chatModels: {}, durableQueue: true, inputReceipt: true, messageReply: 'markdown', messageReplyMigrated: true, showToolCalls: true, maxConcurrentRuns: 3, runIdleTimeoutMinutes: 0 }, access: { allowedUsers: [], allowedChats: [], admins: [], requireMentionInGroup: true }, permissions: { defaultAccess: 'full', maxAccess: 'full' }, workspaces: { default: options.workspace ?? join(root, 'workspaces', 'default') }, codex: { binaryPath: options.binaryPath, inheritCodexHome: true, ignoreUserConfig: false, ignoreRules: false, modelProvider: options.modelProvider ?? 'custom' }, larkCli: { identityPreset: 'bot-only' }, attachments: { maxCount: 10, maxBytes: 104857600, maxFileBytes: 26214400, imageMaxBytes: 26214400, cacheTtlMs: 86400000, cacheMaxBytes: 536870912 }, meeting: { enabled: false, autoJoinOnInvite: false, transcript: { keep: 200, stabilizeMs: 0 }, respondIn: 'meeting', trigger: '@bot', pollIntervalMs: 3000, summaryOnEnd: false, summaryTarget: 'origin' }, comments: {} } } };
}
export function findCodexBinary() {
  if (process.env.LARK_CHANNEL_CODEX_BIN && existsSync(process.env.LARK_CHANNEL_CODEX_BIN))
    return resolve(process.env.LARK_CHANNEL_CODEX_BIN);
  if (process.platform !== 'win32')
    throw Error('This deployment helper currently targets Windows; set LARK_CHANNEL_CODEX_BIN explicitly on other hosts.');
  const pkg = join(process.env.APPDATA ?? '', 'npm', 'node_modules', '@openai', 'codex', 'package.json');
  const require = createRequire(pkg), arch = process.arch === 'arm64' ? 'arm64' : 'x64', triple = arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  const platformRoot = require.resolve('@openai/codex-win32-' + arch + '/package.json');
  const binary = join(platformRoot, '..', 'vendor', triple, 'bin', 'codex.exe');
  if (!existsSync(binary))
    throw Error('Codex native executable was not found; set LARK_CHANNEL_CODEX_BIN.');
  return resolve(binary);
}
export function rejectOldAppId(appId) {
  const old = join(process.env.USERPROFILE ?? '', '.lark-channel', 'config.json');
  if (!existsSync(old))
    return;
  const config = JSON.parse(readFileSync(old, 'utf8'));
  if (Object.values(config.profiles ?? {}).some(p => p.accounts?.app?.id === appId))
    throw Error('This App ID belongs to an existing bot. Use a new application; old bot is untouched.');
}
