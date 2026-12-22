import fs from 'node:fs/promises';
import { existsSync, appendFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import lockfile from 'proper-lockfile';
import { deploymentPaths, rejectOldAppId } from './deployment.mjs';
import { pruneRuntime } from './prune-runtime.mjs';
export async function runSupervisor(options) {
  const paths = deploymentPaths(options.root);
  await fs.mkdir(paths.home, { recursive: true });
  const target = join(paths.home, 'supervisor-owner');
  await fs.writeFile(target, '', { flag: 'a', mode: 0o600 });
  const release = await lockfile.lock(target, { realpath: false, stale: 20000, update: 10000 });
  let stopped = options.signal?.aborted ?? false, child, childStartedAt, killTimer, restarts = 0;
  const knownSecrets = [];
  const secretFile = join(paths.profileDir, 'app-secret.txt');
  if (existsSync(secretFile))
    knownSecrets.push(readFileSync(secretFile, 'utf8').trim());
  const log = text => {
    for (const secret of knownSecrets)
      if (secret)
        text = text.replaceAll(secret, '[REDACTED]'); const date = new Date().toISOString().slice(0, 10); try {
          appendFileSync(join(paths.home, 'supervisor-' + date + '.log'), new Date().toISOString() + ' ' + text + '\n', { mode: 0o600 });
        }
    catch { };
  };
  const stop = () => {
    if (stopped)
      return;
    stopped = true;
    if (!child || child.exitCode !== null)
      return;
    const owned = child, createdAt = childStartedAt;
    if (owned.connected)
      owned.send({ type: 'codex-bot-stop' }, () => { });
    else
      owned.kill('SIGTERM');
    killTimer = setTimeout(() => {
      if (owned !== child || owned.exitCode !== null || owned.signalCode !== null)
        return;
      if (process.platform === 'win32') {
        const executable = join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
        const killer = spawn(executable, ['-NoProfile', '-File', fileURLToPath(new URL('./force-stop-owned-worker.ps1', import.meta.url)), '-OwnedPid', String(owned.pid), '-Entry', options.entry, '-StartedAt', createdAt], { windowsHide: true, stdio: 'ignore' });
        killer.once('error', err => log('owned force-stop failed: ' + err.message));
        killer.once('exit', code => {
          if (code !== 0)
            log('owned force-stop refused/failed code=' + code);
        });
      }
      else
        owned.kill('SIGKILL');
    }, options.stopGraceMs ?? 8000);
  };
  options.signal?.addEventListener('abort', stop, { once: true });
  const poll = setInterval(() => {
    if (existsSync(paths.stopFile))
      stop();
  }, 500);
  try {
    await fs.rm(paths.stopFile, { force: true });
    await fs.writeFile(paths.pidFile, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString(), root: paths.root, home: paths.home, entry: fileURLToPath(import.meta.url) }), { mode: 0o600 });
    while (!stopped) {
      await pruneRuntime(paths.home);
      childStartedAt = new Date().toISOString();
      child = spawn(process.execPath, [options.entry, ...(options.args ?? [])], { cwd: paths.root, windowsHide: true, env: { ...process.env, LARK_CHANNEL_HOME: paths.home, LARK_CHANNEL_SUPERVISED: '1' }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
      log('worker started pid=' + child.pid + ' attempt=' + restarts);
      for (const stream of [child.stdout, child.stderr]) {
        if (!stream)
          continue;
        let buffered = '';
        stream.on('data', chunk => {
          buffered += chunk.toString(); let n; while ((n = buffered.indexOf('\n')) >= 0) {
            log(buffered.slice(0, n).slice(0, 16384));
            buffered = buffered.slice(n + 1);
          } if (buffered.length > 32768) {
            log(buffered.slice(0, 16384) + ' [truncated]');
            buffered = '';
          }
        });
        stream.on('end', () => {
          if (buffered)
            log(buffered.slice(0, 16384));
        });
      }
      const exited = await new Promise(resolveExit => { child.once('error', err => { log('worker error: ' + err.message); resolveExit({ code: null, signal: 'error' }); }); child.once('exit', (code, signal) => resolveExit({ code, signal })); });
      if (killTimer)
        clearTimeout(killTimer);
      log('worker exited ' + JSON.stringify(exited));
      child = undefined;
      if (stopped)
        break;
      restarts++;
      const delay = Math.min(60000, (options.baseDelayMs ?? 5000) * 2 ** Math.min(restarts - 1, 4));
      const end = Date.now() + delay;
      while (!stopped && Date.now() < end)
        await new Promise(r => setTimeout(r, Math.min(250, end - Date.now())));
    }
  }
  finally {
    clearInterval(poll);
    if (killTimer)
      clearTimeout(killTimer);
    options.signal?.removeEventListener('abort', stop);
    await fs.rm(paths.pidFile, { force: true });
    await fs.rm(paths.stopFile, { force: true });
    await release();
  }
}
async function main() {
  const root = fileURLToPath(new URL('..', import.meta.url)), paths = deploymentPaths(root);
  if (!existsSync(paths.configFile))
    throw Error('New bot is not configured. Run scripts/configure-codex-bot.ps1 with the new App ID. Old bot is untouched.');
  if (!existsSync(join(root, 'dist', 'cli.js')))
    throw Error('Build this checkout first (pnpm build).');
  const c = JSON.parse(await fs.readFile(paths.configFile, 'utf8'));
  if (c.profiles?.codex?.agentKind !== 'codex')
    throw Error('This supervisor only launches its own codex profile.');
  rejectOldAppId(c.profiles.codex.accounts.app.id);
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  process.once('SIGTERM', () => controller.abort());
  await runSupervisor({ root, entry: paths.entry, args: ['run', '--profile', 'codex', '--skip-check-lark-cli'], signal: controller.signal });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(err => { console.error(err.message); process.exitCode = 1; });
