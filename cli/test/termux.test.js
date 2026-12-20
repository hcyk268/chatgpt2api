import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareTermuxLaunch, termuxCommand, termuxSettings } from '../bin/termux.js';
import { runtimeVersion } from '../bin/cli.js';

const home = '/data/data/com.termux/files/home';
const options = { env: {}, home, cwd: '/sdcard' };

test('Termux data stays in private home when launched from sdcard', () => {
  const settings = termuxSettings([], options);
  assert.equal(settings.dataDirectory, `${home}/.chatgpt2api`);
  assert.equal(settings.distro, 'ubuntu');
});

test('explicit data directory takes precedence over environment and preserves remaining arguments', () => {
  const settings = termuxSettings(['--port', '8123', '--data-dir', 'my data', '--host', '127.0.0.1'], {
    ...options, env: { CHATGPT2API_HOME: '/ignored', CHATGPT2API_PROOT_DISTRO: 'debian' },
  });
  assert.equal(settings.dataDirectory, '/sdcard/my data');
  assert.equal(settings.distro, 'debian');
  assert.deepEqual(settings.forwarded, ['--port', '8123', '--host', '127.0.0.1']);
  assert.equal(termuxSettings(['--data-dir=~/app data'], options).dataDirectory, `${home}/app data`);
});

test('rejects malformed bind paths and missing option values before starting anything', () => {
  assert.throws(() => termuxSettings(['--data-dir'], options), /requires a directory/);
  assert.throws(() => termuxSettings(['--data-dir', '--port'], options), /requires a directory/);
  assert.throws(() => termuxSettings(['--data-dir=/tmp/a:b'], options), /colon/);
  assert.throws(() => termuxSettings([], { ...options, env: { CHATGPT2API_PROOT_DISTRO: '--help' } }), /container name/);
});

test('proot receives separate arguments, mapped data path and backend environment', () => {
  const settings = termuxSettings(['--port', '8123', '--no-browser', '--data-dir=/sdcard/my data'], options);
  const launch = termuxCommand(settings, `${home}/cache/chatgpt2api-linux-arm64`, {
    CHATGPT2API_AUTH_KEY: 'test value $(not-a-command)',
    CHATGPT2API_HOME: '/must-not-leak-into-guest',
    CHATGPT2API_PROOT_DISTRO: 'ubuntu',
    STORAGE_BACKEND: 'sqlite',
    PATH: '/android/path',
  });
  assert.equal(launch.command, 'proot-distro');
  assert.ok(launch.args.includes('/sdcard/my data:/opt/chatgpt2api-data'));
  assert.ok(launch.args.includes('CHATGPT2API_AUTH_KEY=test value $(not-a-command)'));
  assert.ok(launch.args.includes('STORAGE_BACKEND=sqlite'));
  assert.ok(!launch.args.some(value => value.includes('/must-not-leak') || value.includes('/android/path')));
  assert.equal(launch.args.filter(value => value === '--no-browser').length, 1);
  assert.deepEqual(launch.args.slice(-2), ['--data-dir', '/opt/chatgpt2api-data']);
});

test('missing proot stops before downloading and provides setup instructions', async () => {
  await assert.rejects(prepareTermuxLaunch([], {
    ...options, runtimeVersion, arch: 'arm64',
    probe: async () => { throw Object.assign(new Error('not found'), { code: 'ENOENT' }); },
    download: async () => { assert.fail('must not download without proot'); },
    makeDirectory: async () => { assert.fail('must not write data without proot'); },
  }), /pkg install proot-distro/);
});

test('unsupported architecture or libc fails before downloading', async () => {
  const dependencies = {
    ...options, runtimeVersion,
    download: async () => { assert.fail('must not download'); },
    makeDirectory: async () => { assert.fail('must not write data'); },
  };
  await assert.rejects(prepareTermuxLaunch([], { ...dependencies, arch: 'arm' }), /requires ARM64/);
  for (const libc of ['glibc 2.31', 'musl 1.2.5']) {
    await assert.rejects(prepareTermuxLaunch([], { ...dependencies, arch: 'arm64', probe: async () => libc }), /glibc 2.35/);
  }
});

test('Android selects a Linux ARM64 runtime only after proot preflight succeeds', async () => {
  const events = [];
  const launch = await prepareTermuxLaunch(['--port=8123'], {
    ...options, runtimeVersion, arch: 'arm64', env: { XDG_CACHE_HOME: '/sdcard/cache' },
    probe: async distro => { events.push(['probe', distro]); return 'glibc 2.39\n'; },
    makeDirectory: async directory => { events.push(['mkdir', directory]); },
    download: async request => {
      events.push(['download', request.platform, request.arch]);
      assert.equal(request.directory, `${home}/.cache/chatgpt2api/runtime/${runtimeVersion}/linux-arm64`);
      return `${request.directory}/chatgpt2api-linux-arm64`;
    },
  });
  assert.deepEqual(events, [['probe', 'ubuntu'], ['mkdir', `${home}/.chatgpt2api`], ['download', 'linux', 'arm64']]);
  assert.equal(launch.command, 'proot-distro');
  assert.ok(launch.args.includes('/opt/chatgpt2api-runtime/chatgpt2api-linux-arm64'));
  assert.ok(launch.args.includes('--port=8123'));
  assert.ok(launch.args.includes('--no-browser'));
});
