import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rows, sample, summarize } from './stats.mjs';

test('summarize computes median, p95, and opsPerSecond for render units', () => {
  rows.length = 0;
  summarize('client op', [5, 1, 3, 2, 4]);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { name: 'client op', median: 3, p95: 5, unit: 'ms', samples: 5 });

  summarize('ssr op', [4, 2, 1, 5, 3], 'ms/render');
  assert.equal(rows.length, 2);
  assert.equal(rows[1].median, 3);
  assert.equal(rows[1].p95, 5);
  assert.equal(rows[1].opsPerSecond, 1000 / 3);
});

test('sample runs warmups, collects repetitions, and normalizes by divisor', async () => {
  rows.length = 0;
  let calls = 0;
  await sample('default reps', () => { calls += 1; }, 'ms');
  assert.equal(calls, 3 + 9);
  assert.equal(rows[0].samples, 9);
  assert.ok(rows[0].median >= 0);

  let customCalls = 0;
  await sample('batched', async () => { customCalls += 1; }, 'ms/tap', 4, 10);
  assert.equal(customCalls, 3 + 4);
  assert.equal(rows[1].samples, 4);
  assert.equal(rows[1].unit, 'ms/tap');
});
