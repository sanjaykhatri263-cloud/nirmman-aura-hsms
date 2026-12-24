import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { rm } from 'node:fs/promises';
import { acquireProcessLock } from '../src/process-lock.js';
import { makeTempDir } from './helpers.js';

test('process lock excludes a second owner and can be reacquired after release', async () => {
  const dir = await makeTempDir();
  try {
    const first = acquireProcessLock(dir);
    assert.throws(() => acquireProcessLock(dir), /already owns this society/);
    first.release();
    first.release();
    const next = acquireProcessLock(dir);
    next.release();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('process lock is released by the operating system after its owner is killed', async () => {
  const dir = await makeTempDir();
  const moduleUrl = new URL('../src/process-lock.js', import.meta.url).href;
  const source = `import { acquireProcessLock } from ${JSON.stringify(moduleUrl)};
const lock = acquireProcessLock(${JSON.stringify(dir)});
console.log('LOCK_HELD');
process.stdin.resume();`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', source], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  try {
    const ready = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`child did not acquire lock: ${stderr}`)), 5000);
      child.stdout.once('data', (chunk) => {
        clearTimeout(timer);
        resolve(chunk.toString());
      });
      child.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`child exited before acquiring lock (${code}): ${stderr}`));
      });
    });
    assert.match(ready, /LOCK_HELD/);
    assert.throws(() => acquireProcessLock(dir), /already owns this society/);
    child.kill('SIGKILL');
    await once(child, 'exit');
    const recovered = acquireProcessLock(dir);
    recovered.release();
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await once(child, 'exit');
    }
    await rm(dir, { recursive: true, force: true });
  }
});
