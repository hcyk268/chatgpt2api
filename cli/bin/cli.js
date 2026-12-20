#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { chmod, mkdir, readFile, realpath, rename, stat, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { prepareTermuxLaunch } from './termux.js';

const metadata = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
export const version = metadata.version;
export const runtimeVersion = metadata.chatgpt2api?.runtimeVersion || version;
const repository = 'hcyk268/chatgpt2api';
const supported = new Set(['win32-x64', 'linux-x64', 'linux-arm64', 'darwin-x64', 'darwin-arm64']);

export function assetName(platform = process.platform, arch = process.arch) {
  if (!supported.has(`${platform}-${arch}`)) {
    throw new Error(`Unsupported platform: ${platform}-${arch}. Use the Docker or source installation from https://github.com/${repository}.`);
  }
  return `chatgpt2api-${platform}-${arch}${platform === 'win32' ? '.exe' : ''}`;
}

export function cacheDirectory(platform = process.platform, arch = process.arch) {
  const base = process.platform === 'win32'
    ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'chatgpt2api', 'Cache')
    : join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'chatgpt2api');
  return join(base, 'runtime', runtimeVersion, `${platform}-${arch}`);
}

export function parseChecksum(text, name) {
  const line = text.trim().split(/\r?\n/).find(line => line.trim().split(/\s+/).at(-1) === name);
  const digest = line?.trim().split(/\s+/)[0];
  if (!/^[a-f0-9]{64}$/i.test(digest || '')) throw new Error(`Invalid checksum for ${name}`);
  return digest.toLowerCase();
}

export async function ensureBinary({ platform = process.platform, arch = process.arch, directory = cacheDirectory(platform, arch), fetcher = fetch, baseUrl = `https://github.com/${repository}/releases/download/v${runtimeVersion}` } = {}) {
  const name = assetName(platform, arch);
  const executable = join(directory, name);
  const receipt = `${executable}.sha256`;
  try {
    const expected = (await readFile(receipt, 'utf8')).trim();
    if (/^[a-f0-9]{64}$/.test(expected) && (await stat(executable)).isFile()) {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(executable)) hash.update(chunk);
      if (hash.digest('hex') === expected) return executable;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await mkdir(directory, { recursive: true });
  process.stderr.write(`Downloading ChatGPT2API ${runtimeVersion} for ${platform}-${arch} (first run)...\n`);
  const checksums = await fetcher(`${baseUrl}/SHA256SUMS`, { signal: AbortSignal.timeout(30_000) });
  if (!checksums.ok) throw new Error(`Could not download checksums (HTTP ${checksums.status}). Release v${runtimeVersion} must be published first.`);
  const expected = parseChecksum(await checksums.text(), name);
  const response = await fetcher(`${baseUrl}/${name}`, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok || !response.body) throw new Error(`Could not download ${name} (HTTP ${response.status}).`);
  const temporary = `${executable}.${randomUUID()}.tmp`;
  const temporaryReceipt = `${temporary}.sha256`;
  try {
    const hash = createHash('sha256');
    const hasher = new Transform({ transform(chunk, encoding, callback) { hash.update(chunk); callback(null, chunk); } });
    await pipeline(Readable.fromWeb(response.body), hasher, createWriteStream(temporary, { flags: 'wx', mode: 0o700 }));
    if (hash.digest('hex') !== expected) throw new Error(`Checksum mismatch for ${name}; download discarded.`);
    await chmod(temporary, 0o755);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(temporaryReceipt, expected, { flag: 'wx', mode: 0o600 });
    await rename(temporary, executable);
    await rename(temporaryReceipt, receipt);
    return executable;
  } finally {
    await Promise.all([temporary, temporaryReceipt].map(file => unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; })));
  }
}

export async function main(args = process.argv.slice(2)) {
  if (args.includes('--version')) { console.log(version); return 0; }
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`ChatGPT2API launcher ${version} (backend ${runtimeVersion})\n\nUsage: chatgpt2api [options]\n\n  --port <number>    HTTP port (default: 3000)\n  --host <address>   Bind address (default: 127.0.0.1)\n  --data-dir <path>  Directory containing config.json and data/\n  --no-browser      Do not open the dashboard\n  --version         Show launcher version\n  --help            Show help\n\nThe first run downloads a standalone release. Python is bundled.\nConfiguration: %APPDATA%/chatgpt2api on Windows; ~/.chatgpt2api on macOS/Linux/Termux.\nTermux ARM64 (experimental): install proot-distro and Ubuntu first; see the package README.\nSet CHATGPT2API_HOME to override data or CHATGPT2API_PROOT_DISTRO to select an installed Ubuntu/Debian container.\nGit storage requires Git installed separately.`);
    return 0;
  }
  const launch = process.platform === 'android'
    ? await prepareTermuxLaunch(args, { download: ensureBinary, runtimeVersion })
    : { command: await ensureBinary(), args };
  return runChild(launch);
}

export async function runChild(launch) {
  return await new Promise((resolve, reject) => {
    const child = spawn(launch.command, launch.args, { stdio: 'inherit', windowsHide: true });
    const forward = signal => { if (!child.killed) child.kill(signal); };
    const interrupt = () => forward('SIGINT');
    const terminate = () => forward('SIGTERM');
    process.on('SIGINT', interrupt);
    process.on('SIGTERM', terminate);
    const cleanup = () => { process.off('SIGINT', interrupt); process.off('SIGTERM', terminate); };
    child.once('error', error => { cleanup(); reject(error); });
    child.once('exit', (code, signal) => { cleanup(); resolve(code ?? (signal === 'SIGINT' ? 130 : 1)); });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(await realpath(resolve(process.argv[1]))).href) {
  main().then(code => { process.exitCode = code; }).catch(error => { console.error(`chatgpt2api: ${error.message}`); process.exitCode = 1; });
}
