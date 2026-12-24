import { test } from 'node:test';
import assert from 'node:assert/strict';
import { satisfies } from './semver.mjs';

test('npm caret, tilde, and comparator ranges', () => {
  assert.equal(satisfies('0.3.0', '^0.2.0 || ^0.3.0'), true);
  assert.equal(satisfies('0.2.9', '^0.2.0 || ^0.3.0'), true);
  assert.equal(satisfies('0.4.0', '^0.2.0 || ^0.3.0'), false);
  assert.equal(satisfies('0.3.0-rc.0', '^0.3.0'), false);
  assert.equal(satisfies('0.0.3', '^0.0.3'), true);
  assert.equal(satisfies('0.0.4', '^0.0.3'), false);
  assert.equal(satisfies('0.0.2', '^0.0.3'), false);
  assert.equal(satisfies('1.0.0-alpha.1', '^1.0.0-alpha.0'), true);
  assert.equal(satisfies('1.0.0-alpha.0', '^1.0.0-alpha.1'), false);
  assert.equal(satisfies('1.0.0-alpha.0', '^1.0.0-alpha.0'), true);
  assert.equal(satisfies('1.0.0', '^1.0.0-alpha.0'), true);
  assert.equal(satisfies('18.3.1', '^18.0.0 || ^19.0.0'), true);
  assert.equal(satisfies('19.3.0', '^18.0.0 || ^19.0.0'), true);
  assert.equal(satisfies('18.0.0', '^18.0.0 || ^19.0.0'), true);
  assert.equal(satisfies('20.0.0', '^18.0.0 || ^19.0.0'), false);
  assert.equal(satisfies('17.9.0', '^18.0.0 || ^19.0.0'), false);
  assert.equal(satisfies('20.0.0', '>=18'), true);
  assert.equal(satisfies('18.0.0', '>=18 <20'), true);
  assert.equal(satisfies('20.0.0', '>=18 <20'), false);
  assert.equal(satisfies('18.0.0', '<=18.0.0'), true);
  assert.equal(satisfies('18.0.1', '<=18.0.0'), false);
  assert.equal(satisfies('18.0.1', '>18.0.0'), true);
  assert.equal(satisfies('18.0.0', '>18.0.0'), false);
  assert.equal(satisfies('18.0.0-rc.0', '>=18.0.0'), false);
  assert.equal(satisfies('1.2.3', '~1.2.0'), true);
  assert.equal(satisfies('1.3.0', '~1.2.0'), false);
  assert.equal(satisfies('1.2.0-rc.0', '~1.2.0'), false);
  assert.equal(satisfies('1.2.3', '1.2.3'), true);
  assert.throws(() => satisfies('1.0.0', '^1'), /Unsupported version range token/);
  assert.throws(() => satisfies('1.0.0', 'invalid'), /Unsupported version range token/);
  assert.throws(() => satisfies('not-a-version', '>=1.0.0'), /Unsupported version:/);
  assert.throws(() => satisfies('1.0.0', '  ||  '), /Empty version range/);
});

test('semver 2.0 prerelease ordering, fail-closed branch parsing, and integer bounds', () => {
  assert.equal(satisfies('1.0.0-rc.10', '>=1.0.0-rc.2'), true);
  assert.equal(satisfies('1.0.0-rc.2', '>=1.0.0-rc.10'), false);
  assert.equal(satisfies('1.0.0-alpha.beta', '>1.0.0-alpha.1'), true);
  assert.equal(satisfies('1.0.0-alpha.1', '>1.0.0-alpha'), true);
  assert.equal(satisfies('1.0.0-beta.2', '<1.0.0-beta.11'), true);
  assert.equal(satisfies('1.0.0-rc.' + '9'.repeat(40), '>1.0.0-rc.' + '8'.repeat(40)), true);

  assert.throws(() => satisfies('1.0.0', '1.0.0 || INVALID'), /Unsupported version range token/);
  assert.throws(() => satisfies('1.0.0', '>=2.0.0 INVALID'), /Unsupported version range token/);
  assert.throws(() => satisfies('1.0.0', '1.0.0 || '), /Empty version range/);
  assert.throws(() => satisfies('1.0.0', ' || 1.0.0'), /Empty version range/);
  assert.throws(() => satisfies('1.0.0-alpha..1', '>=1.0.0-alpha.0'), /Unsupported version:/);
  assert.throws(() => satisfies('9'.repeat(400) + '.0.0', '=' + '8'.repeat(400) + '.0.0'), /Unsupported version:/);
});
