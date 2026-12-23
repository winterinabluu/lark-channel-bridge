import fs from 'node:fs/promises';
import { resolve, join, dirname, sep } from 'node:path';
import lockfile from 'proper-lockfile';
const alive = pid => {
  if (!Number.isInteger(pid) || pid <= 0)
    return false; try {
      process.kill(pid, 0);
      return true;
    }
  catch (err) {
    return err.code === 'EPERM';
  }
};
export async function pruneRuntime(home) {
  home = resolve(home);
  home = await fs.realpath(home).catch(() => home);
  const registry = join(home, 'registry', 'processes.json');
  try {
    await fs.access(registry);
  }
  catch (err) {
    if (err.code !== 'ENOENT')
      throw err;
    return;
  }
  const release = await lockfile.lock(registry, { realpath: false, stale: 30000, update: 10000 });
  try {
    const data = JSON.parse(await fs.readFile(registry, 'utf8'));
    const temp = registry + '.prune-' + process.pid;
    try {
      await fs.writeFile(temp, JSON.stringify({ ...data, entries: (data.entries ?? []).filter(e => alive(e.pid)) }), { mode: 0o600 });
      await fs.rename(temp, registry);
    }
    finally {
      await fs.rm(temp, { force: true });
    }
    const locks = join(home, 'registry', 'locks'), boundary = resolve(locks) + sep;
    async function walk(dir) {
      for (const ent of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (ent.isSymbolicLink() || !ent.isDirectory())
          continue;
        const target = join(dir, ent.name);
        if (!ent.name.endsWith('.lock.lock')) {
          await walk(target);
          continue;
        }
        // Validate both lexical and real targets before any recursive removal.
        if (!resolve(target).startsWith(boundary) || !(await fs.realpath(target)).startsWith(boundary))
          throw Error('Lock cleanup escaped the private runtime');
        const meta = target.replace(/\.lock$/, '') + '.meta.json';
        let holder;
        try {
          holder = JSON.parse(await fs.readFile(meta, 'utf8'));
        }
        catch { }
        const validPid = Number.isInteger(holder?.pid) && holder.pid > 0;
        if (validPid && alive(holder.pid))
          continue;
        if (!validPid && Date.now() - (await fs.stat(target)).mtimeMs < 30000)
          continue;
        await fs.rm(target, { recursive: true, force: true });
        await fs.rm(meta, { force: true });
      }
    }
    await walk(locks);
  }
  finally {
    await release();
  }
}
