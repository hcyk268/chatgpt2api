// Exercise the real proot-distro CLI and a real Linux ARM64 runtime on Linux CI.
// This validates the bridge on Linux; an Android device test is still required.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, mkdtemp, readdir, rmdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { ensureBinary, runtimeVersion } from '../cli/bin/cli.js';
import { prepareTermuxLaunch } from '../cli/bin/termux.js';

assert.equal(process.platform, 'linux');
assert.equal(process.arch, 'arm64');
const home = await mkdtemp(join(tmpdir(), 'chatgpt2api-proot-smoke-'));
const port = await new Promise((resolve, reject) => {
  const socket = createServer();
  socket.on('error', reject);
  socket.listen(0, '127.0.0.1', () => { const port = socket.address().port; socket.close(() => resolve(port)); });
});
let child;
let log = '';
try {
  const launch = await prepareTermuxLaunch(['--port', String(port), '--data-dir', home], {
    download: ensureBinary, runtimeVersion, arch: 'arm64', home: homedir(),
    env: { CHATGPT2API_PROOT_DISTRO: 'ubuntu' },
  });
  child = spawn(launch.command, launch.args, { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  child.stdout.on('data', chunk => { log = (log + chunk).slice(-24000); });
  child.stderr.on('data', chunk => { log = (log + chunk).slice(-24000); });
  let spawnError;
  child.once('error', error => { spawnError = error; });
  let html;
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (spawnError) throw spawnError;
    if (child.exitCode !== null || child.signalCode) throw new Error(`proot exited: ${child.exitCode}/${child.signalCode}`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) });
      if (response.ok) { html = await response.text(); break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(html?.includes('<html'), 'Dashboard did not become ready');
  const asset = html.match(/src="(\/_next\/[^\"]+\.js[^\"]*)"/);
  assert.ok(asset, 'Missing frontend JavaScript');
  const javascript = await fetch(`http://127.0.0.1:${port}${asset[1]}`);
  assert.ok(javascript.ok);
  assert.match(javascript.headers.get('content-type'), /javascript/);
  const configuration = JSON.parse(await readFile(join(home, 'config.json'), 'utf8'));
  assert.ok(configuration['auth-key'].length >= 32);
  const models = await fetch(`http://127.0.0.1:${port}/v1/models`, { headers: { Authorization: `Bearer ${configuration['auth-key']}` } });
  assert.ok(models.ok);
  assert.ok(Array.isArray((await models.json()).data));
  assert.equal((await fetch(`http://127.0.0.1:${port}/v1/models`)).status, 401);
  console.log('Proot smoke passed: real Linux ARM64 executable, dashboard, JavaScript, authenticated API, isolated data. Android device testing remains required.');
} catch (error) {
  console.error(log);
  throw error;
} finally {
  if (child?.pid) {
    const closed = new Promise(resolve => child.once('close', resolve));
    try { process.kill(-child.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    await Promise.race([closed, new Promise(resolve => setTimeout(resolve, 5000))]);
    try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
  }
  // CI's temporary data is intentionally left for runner cleanup if nested app data exists.
  const files = await readdir(home);
  if (files.length === 0) await rmdir(home);
}
