import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { posix } from 'node:path';

const guestRuntime = '/opt/chatgpt2api-runtime';
const guestData = '/opt/chatgpt2api-data';
export const setupInstructions = `Termux ARM64 requires Ubuntu via proot-distro (experimental support).
Run once in Termux:
  pkg install proot-distro
  proot-distro install ubuntu
For proot-distro 5 or newer, you can pin the image: proot-distro install ubuntu:24.04
Then run:
  npx @videoveo3pro/chatgpt2api@termux --no-browser
The Ubuntu image and runtime need additional storage; they are not installed automatically.
Do not run the Linux binary directly in Android or from /sdcard.`;

function expandHome(value, home) {
  if (value === '~') return home;
  return value.startsWith('~/') ? posix.join(home, value.slice(2)) : value;
}

export function termuxSettings(args, { env = process.env, home = homedir(), cwd = process.cwd() } = {}) {
  const distro = env.CHATGPT2API_PROOT_DISTRO || 'ubuntu';
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(distro)) throw new Error('CHATGPT2API_PROOT_DISTRO must be an installed container name, for example ubuntu.');
  let dataDirectory = env.CHATGPT2API_HOME || posix.join(home, '.chatgpt2api');
  const forwarded = [];
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === '--data-dir') {
      const value = args[++index];
      if (!value || value.startsWith('--')) throw new Error('--data-dir requires a directory path.');
      dataDirectory = value;
    } else if (argument.startsWith('--data-dir=')) {
      dataDirectory = argument.slice('--data-dir='.length);
      if (!dataDirectory) throw new Error('--data-dir requires a directory path.');
    } else {
      forwarded.push(argument);
    }
  }
  dataDirectory = posix.resolve(cwd, expandHome(dataDirectory, home));
  if (dataDirectory.includes(':')) throw new Error('The Termux data directory cannot contain a colon because proot uses it as a bind separator.');
  if (home.includes(':')) throw new Error('The Termux home directory cannot contain a colon.');
  return { distro, dataDirectory, forwarded, home };
}

export function termuxCommand(settings, executable, env = process.env) {
  const environment = [`CHATGPT2API_HOME=${guestData}`, 'TMPDIR=/tmp'];
  const storageVariables = new Set(['STORAGE_BACKEND', 'DATABASE_URL', 'GIT_REPO_URL', 'GIT_TOKEN', 'GIT_BRANCH', 'GIT_FILE_PATH', 'GIT_AUTH_KEYS_FILE_PATH']);
  for (const [name, value] of Object.entries(env)) {
    if (value && ((name.startsWith('CHATGPT2API_') && !['CHATGPT2API_HOME', 'CHATGPT2API_PROOT_DISTRO'].includes(name)) || storageVariables.has(name))) {
      environment.push(`${name}=${value}`);
    }
  }
  const forwarded = settings.forwarded.includes('--no-browser') ? settings.forwarded : [...settings.forwarded, '--no-browser'];
  return {
    command: 'proot-distro',
    args: ['login', '--bind', `${posix.dirname(executable)}:${guestRuntime}`, '--bind', `${settings.dataDirectory}:${guestData}`, settings.distro,
      '--', '/usr/bin/env', ...environment, `${guestRuntime}/${posix.basename(executable)}`, ...forwarded, '--data-dir', guestData],
  };
}

export async function probeProot(distro) {
  return await new Promise((resolve, reject) => {
    // Constant shell script: user arguments are passed separately and are never shell-expanded.
    const child = spawn('proot-distro', ['login', distro, '--', '/bin/sh', '-c',
      `getconf GNU_LIBC_VERSION && mkdir -p ${guestRuntime} ${guestData}`], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000 });
    let output = '';
    let errors = '';
    child.stdout.on('data', chunk => { output = (output + chunk).slice(-8192); });
    child.stderr.on('data', chunk => { errors = (errors + chunk).slice(-8192); });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve(output) : reject(new Error(errors.trim() || `proot-distro exited with status ${code}`)));
  });
}

export async function prepareTermuxLaunch(args, { download, runtimeVersion, arch = process.arch, env = process.env, home = homedir(), cwd = process.cwd(), probe = probeProot, makeDirectory = mkdir } = {}) {
  if (arch !== 'arm64') throw new Error(`Experimental Termux support currently requires ARM64; this device is ${arch}.`);
  const settings = termuxSettings(args, { env, home, cwd });
  let libc;
  try {
    libc = await probe(settings.distro);
  } catch (error) {
    throw new Error(`${setupInstructions}\n\nCould not start container '${settings.distro}': ${error.message}`);
  }
  const match = libc.match(/glibc\s+(\d+)\.(\d+)/);
  if (!match || Number(match[1]) < 2 || (Number(match[1]) === 2 && Number(match[2]) < 35)) {
    throw new Error('The Termux container needs glibc 2.35 or newer. Use Ubuntu 22.04/24.04 or newer, or Debian 12 or newer. Alpine/musl is not supported.');
  }
  await makeDirectory(settings.dataDirectory, { recursive: true });
  // Always keep executable cache in Termux private home, even when cwd/XDG_CACHE_HOME is /sdcard.
  const directory = posix.join(home, '.cache', 'chatgpt2api', 'runtime', runtimeVersion, 'linux-arm64');
  const executable = await download({ platform: 'linux', arch: 'arm64', directory });
  process.stderr.write('Starting ChatGPT2API through Ubuntu/proot (experimental). Open http://127.0.0.1:3000, or your selected port, in the Android browser.\n');
  process.stderr.write(`Termux data directory: ${settings.dataDirectory} (config.json contains the administrator key).\n`);
  return termuxCommand(settings, executable, env);
}
