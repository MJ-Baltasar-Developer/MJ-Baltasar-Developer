import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectStats, makeFetchJson } from '../src/stats.mjs';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { updateDials } from '../scripts/update-dials.mjs';

// Fake Github: a map of path going to JSON. Any path not in the map is thrown
// so a test also proves which calls were not made
function fakeFetch(map) {
    return async (path) => {
        if (!(path in map)) throw new Error(`unexpected path found ${path}`);
        const value = map[path];
        if (value instanceof Error) throw value;
        return structuredClone(value);
    };
}

const U = 'someone';
const repo = (name, extra = {}) => ({ name, fork: false, private: false, ...extra })

const BASE = {
    [`/users/${U}/repos?per_page=100&type=owner`]: [repo('a'), repo('b'), repo('c', { fork: true })],
    [`/repos/${U}/a/releases?per_page=100`]: [{}, {}, {}],
    [`/repos/${U}/b/releases?per_page=100`]: [],
    [`/repos/${U}/a/languages`]: { Rust: 1, TypeScript: 1 },
    [`/repos/${U}/b/languages`]: { Rust: 5, Python: 2 },
};

test('counts own public repos, their releases and distinct languages', async () => {
  assert.deepEqual(await collectStats(fakeFetch(BASE), U), { projects: 2, releases: 3, languages: 3 });
});

test('drops private repos too', async () => {
  const map = { ...BASE, [`/users/${U}/repos?per_page=100&type=owner`]: [repo('a'), repo('b'), repo('p', { private: true })] };
  assert.equal((await collectStats(fakeFetch(map), U)).projects, 2);
});

test('excluded repos (the profile repo) are not counted or fetched', async () => {
  const map = { ...BASE, [`/users/${U}/repos?per_page=100&type=owner`]: [repo('a'), repo('b'), repo(U)] };
  assert.deepEqual(await collectStats(fakeFetch(map), U, { exclude: [U] }), { projects: 2, releases: 3, languages: 3 });
});

test('rejects when any releases call fails', async () => {
  const map = { ...BASE, [`/repos/${U}/b/releases?per_page=100`]: new Error('GitHub 502') };
  await assert.rejects(collectStats(fakeFetch(map), U), /502/);
});

test('rejects when GitHub lists no public repos', async () => {
  const onlyForks = { ...BASE, [`/users/${U}/repos?per_page=100&type=owner`]: [repo('c', { fork: true })] };
  await assert.rejects(collectStats(fakeFetch(onlyForks), U), /no public repos/);
  const none = { ...BASE, [`/users/${U}/repos?per_page=100&type=owner`]: [] };
  await assert.rejects(collectStats(fakeFetch(none), U), /no public repos/);
});

test('rejects on a non-array repos response', async () => {
  const map = { ...BASE, [`/users/${U}/repos?per_page=100&type=owner`]: { message: 'Not Found' } };
  await assert.rejects(collectStats(fakeFetch(map), U), /repos/);
});

test('makeFetchJson prefixes the API, sends headers, throws with the status', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, headers: opts.headers });
    return url.endsWith('/bad')
      ? { ok: false, status: 403, statusText: 'Forbidden' }
      : { ok: true, json: async () => ({ fine: true }) };
  };

  assert.deepEqual(await makeFetchJson('tok')('/good'), { fine: true });
  assert.equal(calls[0].url, 'https://api.github.com/good');
  assert.equal(calls[0].headers.Authorization, 'Bearer tok');
  assert.equal(calls[0].headers['User-Agent'], 'profile-dials');

  await makeFetchJson()('/good');
  assert.equal(calls[1].headers.Authorization, undefined);

  await assert.rejects(makeFetchJson('tok')('/bad'), /403/);
});

const OLD = '<svg>previous good dials</svg>';
const tempOut = () => {
  const file = join(mkdtempSync(join(tmpdir(), 'dials-')), 'dials.svg');
  writeFileSync(file, OLD);
  return file;
};

test('updateDials writes a checked SVG on success', async () => {
  const outFile = tempOut();
  const stats = await updateDials({ fetchJson: fakeFetch(BASE), user: U, outFile });
  assert.deepEqual(stats, { projects: 2, releases: 3, languages: 3 });
  const svg = readFileSync(outFile, 'utf8');
  assert.match(svg, /PUBLIC PROJECTS/);
  assert.equal(existsSync(`${outFile}.tmp`), false);
});

test('updateDials leaves the old file alone when GitHub fails', async () => {
  const outFile = tempOut();
  const map = { ...BASE, [`/repos/${U}/a/languages`]: new Error('GitHub 403') };
  await assert.rejects(updateDials({ fetchJson: fakeFetch(map), user: U, outFile }), /403/);
  assert.equal(readFileSync(outFile, 'utf8'), OLD);
});

test('updateDials leaves out the profile repo from the count', async () => {
  const outFile = tempOut();
  const map = { ...BASE, [`/users/${U}/repos?per_page=100&type=owner`]: [repo('a'), repo(U)] };
  const stats = await updateDials({ fetchJson: fakeFetch(map), user: U, outFile });
  assert.equal(stats.projects, 1);
});

test('updateDials removes its tmp file when the final rename fails', async () => {
  // outFile is an existing directory, so renameSync(tmp, outFile) must fail
  const outFile = mkdtempSync(join(tmpdir(), 'dials-dir-'));
  try {
    await assert.rejects(updateDials({ fetchJson: fakeFetch(BASE), user: U, outFile }));
    assert.equal(existsSync(`${outFile}.tmp`), false);
  } finally {
    rmSync(outFile, { recursive: true, force: true });
    rmSync(`${outFile}.tmp`, { force: true });
  }
});

test('updateDials leaves the old file alone when the SVG fails checkSvg', async () => {
  const outFile = tempOut();
  await assert.rejects(
    updateDials({ fetchJson: fakeFetch(BASE), user: U, outFile, render: () => '<svg><script/></svg>' }),
    /checkSvg/,
  );
  assert.equal(readFileSync(outFile, 'utf8'), OLD);
});