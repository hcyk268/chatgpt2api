import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { assetName, ensureBinary, parseChecksum, runtimeVersion } from '../bin/cli.js';

async function temporaryDirectory(t) {
  const directory = await mkdtemp(join(tmpdir(), 'chatgpt2api-download-test-'));
  t.after(async () => {
    for (const name of await readdir(directory)) await unlink(join(directory, name));
    await rmdir(directory);
  });
  return directory;
}

function mockDownload(binary, checksum = createHash('sha256').update(binary).digest('hex')) {
  const requests = [];
  return {
    requests,
    fetcher: async url => {
      requests.push(url);
      return new Response(url.endsWith('/SHA256SUMS') ? `${checksum}  ${assetName()}\n` : binary);
    },
  };
}

test('selects native assets and rejects unsupported architectures', () => {
  assert.equal(assetName('win32', 'x64'), 'chatgpt2api-win32-x64.exe');
  assert.equal(assetName('darwin', 'arm64'), 'chatgpt2api-darwin-arm64');
  assert.throws(() => assetName('win32', 'arm64'), /Unsupported platform/);
});

test('checksum parser selects the exact asset and rejects missing or malformed entries', () => {
  assert.equal(parseChecksum(`${'a'.repeat(64)}  other\n${'b'.repeat(64)}  target\n`, 'target'), 'b'.repeat(64));
  assert.throws(() => parseChecksum('bad  target', 'target'), /Invalid checksum/);
  assert.throws(() => parseChecksum(`${'a'.repeat(64)}  other`, 'target'), /Invalid checksum/);
});

test('downloads verified binary, then uses the verified cache offline', async t => {
  const directory = await temporaryDirectory(t);
  const download = mockDownload('standalone executable');
  const executable = await ensureBinary({ directory, ...download, baseUrl: 'https://example.test/v1' });
  assert.equal(await readFile(executable, 'utf8'), 'standalone executable');
  assert.equal(download.requests.length, 2);
  assert.equal(await ensureBinary({ directory, fetcher: () => { throw Error('must remain offline'); } }), executable);
});

test('rejects mismatched downloads and removes temporary files', async t => {
  const directory = await temporaryDirectory(t);
  await assert.rejects(ensureBinary({ directory, ...mockDownload('damaged', '0'.repeat(64)) }), /Checksum mismatch/);
  assert.deepEqual(await readdir(directory), []);
});

test('repairs a damaged cache from a verified download', async t => {
  const directory = await temporaryDirectory(t);
  const download = mockDownload('correct');
  const executable = await ensureBinary({ directory, ...download });
  await writeFile(executable, 'damaged');
  await ensureBinary({ directory, ...download });
  assert.equal(await readFile(executable, 'utf8'), 'correct');
  assert.equal(download.requests.length, 4);
});

test('unpublished release returns an actionable error', async t => {
  const directory = await temporaryDirectory(t);
  await assert.rejects(ensureBinary({ directory, fetcher: async () => new Response('', { status: 404 }) }), /Release v.*must be published first/);
  assert.deepEqual(await readdir(directory), []);
});

test('explicit Linux ARM64 target downloads the backend release independently of launcher version', async t => {
  const directory = await temporaryDirectory(t);
  const binary = 'linux arm64 executable';
  const digest = createHash('sha256').update(binary).digest('hex');
  const requests = [];
  const executable = await ensureBinary({
    platform: 'linux', arch: 'arm64', directory,
    fetcher: async url => {
      requests.push(url);
      return new Response(url.endsWith('/SHA256SUMS') ? `${digest}  chatgpt2api-linux-arm64\n` : binary);
    },
  });
  assert.ok(requests[0].endsWith(`/v${runtimeVersion}/SHA256SUMS`));
  assert.ok(requests[1].endsWith(`/v${runtimeVersion}/chatgpt2api-linux-arm64`));
  assert.equal(await readFile(executable, 'utf8'), binary);
});
