import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deploymentPaths, buildBotConfig, findCodexBinary, rejectOldAppId } from './deployment.mjs';
async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 65536)
      throw Error('Input too large');
  }
  const values = JSON.parse(input);
  if (typeof values.appSecret !== 'string' || values.appSecret.trim().length < 8)
    throw Error('Missing App Secret');
  rejectOldAppId(values.appId);
  const root = fileURLToPath(new URL('..', import.meta.url)), p = deploymentPaths(root);
  if (existsSync(p.configFile))
    throw Error('Configuration already exists; refusing to overwrite');
  const config = buildBotConfig(root, { appId: values.appId, binaryPath: findCodexBinary(), workspace: values.workspace || undefined, defaultModel: values.defaultModel, modelProvider: values.modelProvider });
  await fs.mkdir(p.profileDir, { recursive: true });
  await fs.mkdir(config.profiles.codex.workspaces.default, { recursive: true });
  await fs.writeFile(p.profileDir + '/app-secret.txt', values.appSecret.trim(), { mode: 0o600, flag: 'wx' });
  await fs.writeFile(p.configFile, JSON.stringify(config, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  console.log('新机器人本机配置已创建。未连接飞书、未启动服务、未修改旧机器人。');
}
main().catch(() => { console.error('新机器人配置未完成。请检查 App ID、已有配置和本机目录访问权限；凭据没有打印。'); process.exitCode = 1; });
