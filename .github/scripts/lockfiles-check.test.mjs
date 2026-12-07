import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { versionsFromBunLock, parseJsonc } from './lockfiles-check.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('the committed bun.lock resolves a dependency graph', () => {
  const bunLock = parseJsonc(readFileSync(resolve(root, 'bun.lock'), 'utf8'));
  const versions = versionsFromBunLock(bunLock);
  assert.ok(versions.size > 0);
});

test('parseJsonc handles comments, escaped quotes, and trailing commas', () => {
  const parsed = parseJsonc('{\n// header comment\n"key": "val\\"ue",\n"arr": [1, 2,],\n}');
  assert.deepEqual(parsed, { key: 'val"ue', arr: [1, 2] });
  // Comment at EOF without trailing newline.
  assert.deepEqual(parseJsonc('{"a": 1}\n// eof comment'), { a: 1 });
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
});

test('CLI entrypoint validates bun.lock', () => {
  const out = execFileSync(process.execPath, [resolve(root, '.github/scripts/lockfiles-check.mjs')], { encoding: 'utf8' });
  assert.match(out, /bun\.lock resolves \d+ packages/);
});
