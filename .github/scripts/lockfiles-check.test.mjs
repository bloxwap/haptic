import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { versionsFromBunLock, parseJsonc } from './lockfiles-check.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('the committed bun.lock resolves a dependency graph', () => {
  const bunLock = parseJsonc(readFileSync(resolve(root, 'bun.lock'), 'utf8'));
  const versions = versionsFromBunLock(bunLock);
  assert.ok(versions.size > 0);
});

test('parseJsonc handles comments, escaped quotes, CRLF, block comments, and trailing commas', () => {
  const parsed = parseJsonc('{\r\n// header comment\r\n/* block comment */\n"key": "val\\"ue",\n"arr": [1, 2, // trailing\n],\n}');
  assert.deepEqual(parsed, { key: 'val"ue', arr: [1, 2] });
  // Comment at EOF without trailing newline.
  assert.deepEqual(parseJsonc('{"a": 1}\n// eof comment'), { a: 1 });
  // CR-only line endings.
  assert.deepEqual(parseJsonc('{\r// cr comment\r"a": 1,\r}'), { a: 1 });
  assert.throws(() => parseJsonc('/* unterminated'), SyntaxError);
});

test('parseJsonc rejects JavaScript expressions and Unicode line terminators without executing code', () => {
  const marker = Symbol.for('haptic.parseJsonc.test');
  delete globalThis[marker];
  const payloads = [
    `(() => { globalThis[Symbol.for('haptic.parseJsonc.test')] = true; return {}; })()`,
    `{ "a": (globalThis[Symbol.for('haptic.parseJsonc.test')] = true, 1) }`,
    `{\n// comment\u2028(globalThis[Symbol.for('haptic.parseJsonc.test')] = true),\n"a": 1\n}`,
    `{\n// comment\u2029(globalThis[Symbol.for('haptic.parseJsonc.test')] = true),\n"a": 1\n}`,
  ];
  for (const payload of payloads) {
    assert.throws(() => parseJsonc(payload), SyntaxError);
    assert.equal(globalThis[marker], undefined, 'Payload must never execute JavaScript');
  }
});

test('hig-check.mjs parses bun.lock safely without dynamic JS evaluation', () => {
  const source = readFileSync(resolve(root, '.github/scripts/hig-check.mjs'), 'utf8');
  assert.doesNotMatch(source, /\bnew\s+Function\b|\beval\s*\(/);

  const dir = mkdtempSync(join(tmpdir(), 'haptic-hig-check-'));
  const sentinel = join(dir, 'pwned');
  try {
    mkdirSync(join(dir, 'apps/docs'), { recursive: true });
    writeFileSync(join(dir, 'apps/docs/package.json'), JSON.stringify({ dependencies: { '@bloxwap/hig': '0.2.0' } }));
    // Embed an IIFE that would create `sentinel` and print a marker if bun.lock were evaluated as JS.
    writeFileSync(
      join(dir, 'bun.lock'),
      `(() => { console.log('RCE_' + 'TRIGGERED'); process.mainModule?.require?.('node:fs')?.writeFileSync(${JSON.stringify(sentinel)}, 'x'); return {}; })()`,
    );
    const result = spawnSync(process.execPath, [resolve(root, '.github/scripts/hig-check.mjs')], {
      cwd: dir,
      encoding: 'utf8',
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /SyntaxError/);
    assert.doesNotMatch(result.stdout, /RCE_TRIGGERED/);
    assert.doesNotMatch(result.stderr, /RCE_TRIGGERED/);
    assert.equal(existsSync(sentinel), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('version sets ignore workspace links, handle empty locks, and reject unreadable specs', () => {
  const bunLock = {
    packages: {
      left: ['left@1.0.0'],
      '@bloxwap/haptic': ['@bloxwap/haptic@workspace:packages/haptic'],
      invalid: [null],
    },
  };
  const versions = versionsFromBunLock(bunLock);
  assert.deepEqual([...versions.keys()], ['left']);
  assert.deepEqual([...versions.get('left')], ['1.0.0']);
  bunLock.packages.left = ['left@2.0.0'];
  assert.deepEqual([...versionsFromBunLock(bunLock).get('left')], ['2.0.0']);
  assert.equal(versionsFromBunLock({}).size, 0);
  assert.throws(() => versionsFromBunLock({ packages: { bad: ['noversion'] } }), /Unreadable bun\.lock package spec/);
  assert.throws(() => versionsFromBunLock({ packages: { bad: ['foo@'] } }), /Unreadable bun\.lock package spec/);
  assert.throws(() => versionsFromBunLock({ packages: { bad: ['@scope/foo@'] } }), /Unreadable bun\.lock package spec/);
  assert.throws(() => versionsFromBunLock(parseJsonc('null')), /Invalid bun\.lock payload/);
  assert.throws(() => versionsFromBunLock([]), /Invalid bun\.lock payload/);
  assert.throws(() => versionsFromBunLock({ packages: [] }), /Invalid bun\.lock packages map/);
});

test('parseJsonc strips trailing commas in linear time on large whitespace-padded inputs', () => {
  const input = '[' + ('1,' + ' '.repeat(50)).repeat(10000) + '1,\n   ]';
  const start = performance.now();
  const parsed = parseJsonc(input);
  const elapsedMs = performance.now() - start;
  assert.equal(parsed.length, 10001);
  assert.ok(elapsedMs < 500, `Expected linear-time parseJsonc (<500ms), took ${elapsedMs.toFixed(1)}ms`);
});

test('CLI entrypoint validates bun.lock', () => {
  const out = execFileSync(process.execPath, [resolve(root, '.github/scripts/lockfiles-check.mjs')], { encoding: 'utf8' });
  assert.match(out, /bun\.lock resolves \d+ packages/);
});
