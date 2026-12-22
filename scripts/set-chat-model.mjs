import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deploymentPaths } from './deployment.mjs';
const p = deploymentPaths(fileURLToPath(new URL('..', import.meta.url)));
async function main() {
  const [chatId, model] = process.argv.slice(2);
  if (!/^oc_[a-zA-Z0-9_-]+$/.test(chatId ?? '') || !/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,127}$/.test(model ?? ''))
    throw Error('Usage: node scripts/set-chat-model.mjs oc_CHAT_ID MODEL_ID');
  if (existsSync(p.pidFile)) {
    const meta = JSON.parse(await fs.readFile(p.pidFile, 'utf8'));
    try {
      process.kill(meta.pid, 0);
      throw Error('请先停止新机器人，再调整群模型；旧机器人无需停止。');
    }
    catch (err) {
      if (err.code !== 'ESRCH')
        throw err;
    }
  }
  const config = JSON.parse(await fs.readFile(p.configFile, 'utf8'));
  const profile = config.profiles.codex;
  if (profile.agentKind !== 'codex')
    throw Error('Not an independent Codex profile');
  profile.preferences.chatModels ??= {};
  profile.preferences.chatModels[chatId] = model;
  const temp = p.configFile + '.tmp';
  try {
    await fs.writeFile(temp, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
    await fs.rename(temp, p.configFile);
  }
  finally {
    await fs.rm(temp, { force: true });
  }
  console.log('已配置该群模型为 ' + model + '；默认模型不变。启动新机器人后生效。');
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
