import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from './process.mjs';

test('run captures stdout of a successful subprocess', async () => {
  const out = await run(process.execPath, ['-e', 'process.stdout.write("hello-bench")']);
  assert.equal(out, 'hello-bench');
});

test('run rejects on non-zero exit code, signal termination, and spawn error', async () => {
  await assert.rejects(
    run(process.execPath, ['-e', 'process.exit(2)']),
    /exited 2/,
  );
  await assert.rejects(
    run(process.execPath, ['-e', 'process.kill(process.pid, "SIGTERM")']),
    /exited SIGTERM/,
  );
  await assert.rejects(
    run('/nonexistent-haptic-bench-binary-000', []),
    /ENOENT/,
  );
});
