import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('pending-certification decisions have unique versions and a recorded implementation', () => {
  const seen = new Set();
  const files = readdirSync('.github/planning').filter(name => name.endsWith('-release.json')).sort();
  assert.ok(files.includes('initial-release.json'));
  assert.ok(files.includes('0.2.0-release.json'));
  assert.ok(files.includes('0.3.0-release.json'));
  assert.ok(files.includes('0.4.0-release.json'));
  for (const name of files) {
    const decision = JSON.parse(readFileSync(`.github/planning/${name}`, 'utf8'));
    assert.equal(decision.deviceCertification, 'pending');
    assert.ok(decision.reason && Number.isFinite(Date.parse(decision.decidedAt)), `Missing decision metadata in ${name}.`);
    assert.match(decision.implementationCommit ?? '', /^[a-f0-9]{40}$/, `Invalid implementation commit in ${name}.`);
    assert.ok(Array.isArray(decision.versions) && decision.versions.length > 0, `Missing versions in ${name}.`);
    for (const version of decision.versions) {
      assert.equal(seen.has(version), false, `Version ${version} is claimed by more than one pending-certification decision.`);
      seen.add(version);
    }
  }
  assert.ok(seen.has('0.1.0'));
  assert.ok(seen.has('0.2.0'));
  assert.ok(seen.has('0.3.0'));
  assert.ok(seen.has('0.4.0'));
});

import { assertBuildManifests, verifiedBuildPaths } from './release-inputs.mjs';
test('verification covers export routing, packaging and build tooling while allowing release prose', () => {
  const library = JSON.parse(readFileSync('packages/haptic/package.json', 'utf8'));
  const root = JSON.parse(readFileSync('package.json', 'utf8'));
  assertBuildManifests(library, { ...library, description: 'Release prose' }, root, root);
  for (const key of ['exports', 'main', 'react-native', 'files', 'sideEffects', 'devDependencies', 'peerDependenciesMeta', 'scripts']) {
    assert.throws(() => assertBuildManifests(library, { ...library, [key]: null }, root, root), new RegExp(key));
  }
  for (const key of ['overrides', 'scripts', 'engines']) {
    assert.throws(() => assertBuildManifests(library, library, root, { ...root, [key]: null }), new RegExp(key));
  }
  for (const path of ['packages/haptic/tsup.config.ts', 'bun.lock', '.github/workflows/publish_npm.yml', '.github/scripts']) assert.ok(verifiedBuildPaths.includes(path));
});

test('publish_npm.yml enforces clean checkout, pinned bun, immutable commit SHA, and complete sparse-checkout', () => {
  const workflow = readFileSync('.github/workflows/publish_npm.yml', 'utf8');
  assert.doesNotMatch(workflow, /clean:\s*false/);
  assert.doesNotMatch(workflow, /-e\s+node_modules/);
  assert.match(workflow, /bun-version:\s*['"]1\.4\.4['"]/);
  assert.match(workflow, /ref:\s*\$\{\{\s*github\.sha\s*\}\}/);
  assert.match(workflow, /ref:\s*\$\{\{\s*needs\.validate\.outputs\.commit_sha\s*\}\}/);
  assert.doesNotMatch(workflow, /ref:\s*\$\{\{\s*github\.event\.release\.tag_name\s*\}\}/);
  assert.match(workflow, /\/\.github\/scripts\/check-publish-auth\.mjs/);
  assert.match(workflow, /\/\.github\/scripts\/sha256\.sh/);
  assert.doesNotMatch(workflow, /\/packages\/haptic\/package\.json/);
  assert.match(workflow, /bun run coverage/);
});
