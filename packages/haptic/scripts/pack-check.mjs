import { strict as assert } from 'node:assert';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import React from 'react';
import { renderToString } from 'react-dom/server';

const EXPECTED_FILES = [
  'dist/index.js', 'dist/index.cjs', 'dist/index.d.ts', 'dist/index.d.cts',
  'dist/feedback.js', 'dist/feedback.cjs', 'dist/feedback.d.ts', 'dist/feedback.d.cts',
  'dist/native.js', 'dist/native.cjs', 'dist/native.d.ts', 'dist/native.d.cts',
  'package.json', 'README.md', 'LICENSE', 'CHANGELOG.md',
];

const EXPECTED_EXPORTS = [
  'Haptic', 'HapticTarget', 'isIOSWebKitWithoutVibration', 'useIOSNativeHaptics',
  'canTriggerHaptic', 'triggerHaptic', 'haptics', 'useHaptics',
  'hapticsEnabled', 'setHapticsEnabled', 'subscribeHapticsEnabled',
].sort();

function leadingDirectives(source) {
  const directives = [];
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) continue;
    if (!/^(['"])use \w+\1;?$/.test(trimmed)) break;
    directives.push(trimmed.replace(/['";]/g, ''));
  }
  return directives;
}

function runNpm(args, cwd) {
  const binDir = dirname(process.execPath);
  const candidates = [
    join(binDir, '../lib/node_modules/npm/bin/npm-cli.js'),
    join(binDir, 'node_modules/npm/bin/npm-cli.js'),
  ];
  const cli = candidates.find(existsSync);
  const result = cli
    ? spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', env: process.env })
    : spawnSync('npm', args, { cwd, encoding: 'utf8', env: process.env });
  if (result.status !== 0) {
    throw new Error(`npm ${args.join(' ')} failed\n${result.stdout ?? ''}\n${result.stderr ?? ''}\n${result.error ?? ''}`);
  }
  return result.stdout;
}

function readTarGz(archivePath) {
  const tar = gunzipSync(readFileSync(archivePath));
  const files = new Map();
  for (let offset = 0; offset + 512 <= tar.length; ) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every(byte => byte === 0)) break;
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const name = prefix ? `${prefix}/${rawName}` : rawName;
    const size = parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim() || '0', 8);
    const dataStart = offset + 512;
    files.set(name, tar.subarray(dataStart, dataStart + size).toString('utf8'));
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return files;
}

const temporary = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), 'haptic-pack-'));
try {
  const [packed] = JSON.parse(runNpm(['pack', '.', '--ignore-scripts', '--json', '--pack-destination', temporary], process.cwd()));
  const paths = packed.files.map(file => file.path);
  for (const required of EXPECTED_FILES) {
    if (!paths.includes(required)) throw new Error(`Missing published file: ${required}`);
  }
  for (const path of paths) {
    if (!/^(dist\/(index|feedback|native)\.(js|cjs|d\.ts|d\.cts)|package\.json|README\.md|LICENSE|CHANGELOG\.md)$/.test(path)) {
      throw new Error(`Unexpected published file: ${path}`);
    }
  }
  const archive = readTarGz(join(temporary, packed.filename));
  const readPacked = path => {
    const content = archive.get(`package/${path}`);
    if (content === undefined) throw new Error(`Missing packed entry: package/${path}`);
    return content;
  };
  const manifest = JSON.parse(readPacked('package.json'));
  if (manifest.name !== '@bloxwap/haptic' || manifest.publishConfig.access !== 'public') throw new Error('Incorrect publication identity.');
  if (Object.keys(manifest.dependencies ?? {}).length !== 0) throw new Error(`Unexpected runtime dependencies: ${Object.keys(manifest.dependencies ?? {}).join(', ')}`);
  for (const dtsPath of ['dist/index.d.ts', 'dist/index.d.cts', 'dist/native.d.ts', 'dist/native.d.cts', 'dist/feedback.d.ts', 'dist/feedback.d.cts']) {
    if (/['"]web-haptics['"]/.test(readPacked(dtsPath))) throw new Error(`${dtsPath} must not reference web-haptics.`);
  }
  for (const jsPath of ['dist/index.js', 'dist/index.cjs', 'dist/native.js', 'dist/native.cjs', 'dist/feedback.js', 'dist/feedback.cjs']) {
    if (/\/\/# sourceMappingURL=/.test(readPacked(jsPath))) throw new Error(`${jsPath} must not emit a dangling sourceMappingURL comment.`);
  }
  for (const [path, required] of [['dist/index.js', true], ['dist/index.cjs', true], ['dist/feedback.js', false], ['dist/feedback.cjs', false], ['dist/native.js', false], ['dist/native.cjs', false]]) {
    const directives = leadingDirectives(readPacked(path));
    const hasClient = directives.includes('use client');
    if (hasClient !== required) throw new Error(`${path} ${required ? 'must' : 'must not'} keep a leading "use client" directive (found: ${directives.join(', ') || 'none'}).`);
  }
  if (!leadingDirectives(readPacked('dist/index.cjs')).includes('use strict')) throw new Error('dist/index.cjs must keep its leading "use strict" directive.');

  // Fast offline ESM/CJS/SSR check against the built package exports.
  Reflect.deleteProperty(globalThis, 'navigator');
  const require = createRequire(import.meta.url);
  const esm = await import('@bloxwap/haptic');
  const cjs = require('@bloxwap/haptic');
  const changes = [];
  const unsubscribe = cjs.subscribeHapticsEnabled(on => changes.push(on));
  esm.setHapticsEnabled(false);
  assert.equal(cjs.hapticsEnabled(), false);
  cjs.setHapticsEnabled(true);
  assert.equal(esm.hapticsEnabled(), true);
  assert.deepEqual(changes, [false, true]);
  unsubscribe();

  assert.equal(typeof (await import('@bloxwap/haptic/feedback')).createHapticAdapter, 'function');
  assert.equal(typeof require('@bloxwap/haptic/feedback').createNativeHapticAdapter, 'function');
  for (const api of [esm, cjs]) {
    assert.deepEqual(Object.keys(api).sort(), EXPECTED_EXPORTS);
    assert.equal(api.Haptic, api.HapticTarget);
    assert.equal(api.isIOSWebKitWithoutVibration(), false);
    assert.deepEqual(api.canTriggerHaptic(), { available: false, mechanism: 'none', observed: false, reason: 'browser-unavailable' });
    assert.deepEqual(await api.triggerHaptic(), { delivered: false, mechanism: 'none', reason: 'browser-unavailable' });
    const html = renderToString(React.createElement(api.Haptic, null, React.createElement('button', { type: 'button' }, 'Consumer')));
    assert.match(html, /Consumer/);
    assert.doesNotMatch(html, /type="checkbox"/);
  }
  console.log(`Verified exact tarball allowlist (${paths.length} files), metadata, directives, and offline ESM/CJS/SSR imports.`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
