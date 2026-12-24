import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { chmodSync, existsSync, lstatSync, mkdirSync, renameSync, symlinkSync, statSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireProcessLock, assertProcessLock, getProcessLockScope } from '../src/process-lock.js';
import { restoreBackup } from '../src/backup.js';
import { makeTempDir } from './helpers.js';

test('process lock excludes a second owner and can be reacquired after release', async () => {
  const dir = await makeTempDir();
  try {
    const first = acquireProcessLock(dir, join(dir, 'config'));
    assert.throws(() => acquireProcessLock(dir, join(dir, 'config')), /already owns this society/);
    first.release();
    const next = acquireProcessLock(dir, join(dir, 'config'));
    first.release(); // A previous owner must not release a successor's lock.
    assert.throws(() => acquireProcessLock(dir, join(dir, 'config')), /already owns this society/);
    next.release();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('process lock does not change permissions on an existing society data directory', { skip: process.platform === 'win32' }, async () => {
  const dir = await makeTempDir();
  try {
    chmodSync(dir, 0o750);
    const before = statSync(dir).mode & 0o777;
    const lock = acquireProcessLock(dir, join(dir, 'config'));
    const after = statSync(dir).mode & 0o777;
    assert.equal(after, before, 'acquiring the lock must not alter existing data-directory permissions');
    lock.release();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('process lock refuses a pre-existing symbolic-link path', { skip: process.platform === 'win32' }, async () => {
  const dir = await makeTempDir();
  const target = join(dir, 'unrelated.sqlite');
  const lockPath = join(dir, '.hsms-process-lock.sqlite');
  try {
    const targetDb = new (await import('node:sqlite')).DatabaseSync(target);
    targetDb.exec('CREATE TABLE sentinel (value TEXT); INSERT INTO sentinel VALUES (\'untouched\')');
    targetDb.close();
    symlinkSync(target, lockPath);
    assert.throws(() => acquireProcessLock(dir, join(dir, 'config')), /not a regular file/);
    assert.equal(lstatSync(lockPath).isSymbolicLink(), true);
    const checkDb = new (await import('node:sqlite')).DatabaseSync(target, { readOnly: true });
    assert.equal(checkDb.prepare('SELECT value FROM sentinel').get().value, 'untouched');
    checkDb.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('process lock rejects a symlinked config root', { skip: process.platform === 'win32' }, async () => {
  const dir = await makeTempDir();
  const realConfig = join(dir, 'real-config');
  const configLink = join(dir, 'config');
  try {
    mkdirSync(realConfig);
    symlinkSync(realConfig, configLink, 'dir');
    assert.throws(
      () => acquireProcessLock(dir, configLink),
      /config path must be a real directory/i,
    );
    assert.equal(lstatSync(configLink).isSymbolicLink(), true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('process lock detects config-root replacement before restore operations', { skip: process.platform === 'win32' }, async () => {
  const dir = await makeTempDir();
  const configDir = join(dir, 'config');
  const movedConfig = join(dir, 'config-original');
  const replacement = join(dir, 'replacement-config');
  mkdirSync(configDir);
  mkdirSync(replacement);
  const lock = acquireProcessLock(dir, configDir);
  try {
    renameSync(configDir, movedConfig);
    symlinkSync(replacement, configDir, 'dir');
    assert.throws(
      () => assertProcessLock(lock, dir, configDir),
      /locked society config directory is no longer safe|was replaced/i,
    );
    await assert.rejects(
      () => restoreBackup({
        file: join(dir, 'missing.hsmsbak'),
        passphrase: 'not-used',
        masterKey: null,
        dataDir: dir,
        vaultDir: join(dir, 'vault'),
        dbPath: join(dir, 'hsms.db'),
        configDir,
        processLock: lock,
      }),
      /locked society config directory is no longer safe|was replaced/i,
    );
    assert.equal(existsSync(join(replacement, 'society.json')), false);
  } finally {
    lock.release();
    await rm(dir, { recursive: true, force: true });
  }
});

test('process lock detects data-root replacement at the same path before restore operations', { skip: process.platform === 'win32' }, async () => {
  const dir = await makeTempDir();
  const dataDir = join(dir, 'data');
  const movedData = join(dir, 'data-original');
  const configDir = join(dir, 'config');
  mkdirSync(dataDir);
  mkdirSync(configDir);
  const lock = acquireProcessLock(dataDir, configDir);
  try {
    renameSync(dataDir, movedData);
    mkdirSync(dataDir);
    writeFileSync(join(dataDir, 'replacement-sentinel.txt'), 'must remain untouched');
    assert.throws(
      () => assertProcessLock(lock, dataDir, configDir),
      /locked society data directory was replaced/i,
    );
    assert.throws(
      () => getProcessLockScope(lock),
      /locked society data directory was replaced/i,
    );
    await assert.rejects(
      () => restoreBackup({
        file: join(dir, 'missing.hsmsbak'),
        passphrase: 'not-used',
        masterKey: null,
        dataDir,
        vaultDir: join(dataDir, 'vault'),
        dbPath: join(dataDir, 'hsms.db'),
        configDir,
        processLock: lock,
      }),
      /locked society data directory was replaced/i,
    );
    assert.equal(readFileSync(join(dataDir, 'replacement-sentinel.txt'), 'utf8'), 'must remain untouched');
    assert.equal(existsSync(join(dataDir, '.hsms-process-lock.sqlite')), false);
  } finally {
    lock.release();
    await rm(dir, { recursive: true, force: true });
  }
});

test('process lock is released by the operating system after its owner is killed', async () => {
  const dir = await makeTempDir();
  const moduleUrl = new URL('../src/process-lock.js', import.meta.url).href;
  const source = `import { acquireProcessLock } from ${JSON.stringify(moduleUrl)};
const lock = acquireProcessLock(${JSON.stringify(dir)}, ${JSON.stringify(join(dir, 'config'))});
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
    assert.throws(() => acquireProcessLock(dir, join(dir, 'config')), /already owns this society/);
    child.kill('SIGKILL');
    await once(child, 'exit');
    const recovered = acquireProcessLock(dir, join(dir, 'config'));
    recovered.release();
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await once(child, 'exit');
    }
    await rm(dir, { recursive: true, force: true });
  }
});

test('server acquires the lock before attempting to read mutable society configuration', async () => {
  const dir = await makeTempDir();
  const dataDir = join(dir, 'data');
  const missingConfigDir = join(dir, 'not-created-config');
  const serverPath = fileURLToPath(new URL('../src/server.js', import.meta.url));
  try {
    const result = spawn(process.execPath, [serverPath], {
      env: { ...process.env, HSMS_DATA_DIR: dataDir, HSMS_CONFIG_DIR: missingConfigDir },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    result.stderr.setEncoding('utf8');
    result.stderr.on('data', (chunk) => { stderr += chunk; });
    const [code] = await once(result, 'exit');
    assert.notEqual(code, 0);
    assert.match(stderr, /society\.json|ENOENT/);
    assert.equal(existsSync(join(dataDir, '.hsms-process-lock.sqlite')), true, 'lock DB must exist before config parsing fails');
    const lock = acquireProcessLock(dataDir, missingConfigDir);
    lock.release();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('restore CLI acquires the lock before reading mutable society configuration', async () => {
  const dir = await makeTempDir();
  const dataDir = join(dir, 'data');
  const missingConfigDir = join(dir, 'not-created-config');
  const restorePath = fileURLToPath(new URL('../scripts/restore.js', import.meta.url));
  try {
    const child = spawn(process.execPath, [restorePath, join(dir, 'not-a-backup.hsmsbak'), '--yes'], {
      env: { ...process.env, HSMS_DATA_DIR: dataDir, HSMS_CONFIG_DIR: missingConfigDir },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const [code] = await once(child, 'exit');
    assert.notEqual(code, 0);
    assert.match(stderr, /society\.json|ENOENT/);
    assert.equal(existsSync(join(dataDir, '.hsms-process-lock.sqlite')), true, 'lock DB must exist before config parsing fails');
    const lock = acquireProcessLock(dataDir, missingConfigDir);
    lock.release();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('two processes racing to create the lock database cannot both become owners', async () => {
  const dir = await makeTempDir();
  const moduleUrl = new URL('../src/process-lock.js', import.meta.url).href;
  const source = `import { acquireProcessLock } from ${JSON.stringify(moduleUrl)};
process.stdout.write('READY\\n');
process.stdin.once('data', () => {
  try {
    acquireProcessLock(${JSON.stringify(dir)}, ${JSON.stringify(join(dir, 'config'))});
    console.log('ACQUIRED');
    process.stdin.resume();
  } catch {
    console.log('BLOCKED');
    process.exit(0);
  }
});`;
  const children = [0, 1].map(() => spawn(process.execPath, ['--input-type=module', '-e', source], {
    stdio: ['pipe', 'pipe', 'pipe'],
  }));
  const readers = children.map((child) => createInterface({ input: child.stdout }));
  try {
    await Promise.all(readers.map((reader) => new Promise((resolve, reject) => {
      reader.once('line', (line) => line === 'READY' ? resolve() : reject(new Error(`unexpected child line: ${line}`)));
    })));
    children.forEach((child) => child.stdin.write('go\\n'));
    const outcomes = await Promise.all(readers.map((reader) => new Promise((resolve) => {
      reader.once('line', resolve);
    })));
    assert.equal(outcomes.filter((line) => line === 'ACQUIRED').length, 1, outcomes.join(', '));
    assert.equal(outcomes.filter((line) => line === 'BLOCKED').length, 1, outcomes.join(', '));
    const owner = children[outcomes.indexOf('ACQUIRED')];
    owner.kill('SIGKILL');
    await once(owner, 'exit');
    const recovered = acquireProcessLock(dir, join(dir, 'config'));
    recovered.release();
  } finally {
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGKILL');
        await once(child, 'exit');
      }
    }
    readers.forEach((reader) => reader.close());
    await rm(dir, { recursive: true, force: true });
  }
});

test('restore engine refuses database or vault targets outside the locked society directory', async () => {
  const dir = await makeTempDir();
  const other = await makeTempDir();
  const configDir = join(dir, 'config');
  const lock = acquireProcessLock(dir, configDir);
  try {
    await assert.rejects(
      () => restoreBackup({
        file: join(dir, 'missing.hsmsbak'),
        passphrase: 'not-used',
        masterKey: null,
        dataDir: dir,
        configDir,
        vaultDir: join(other, 'vault'),
        dbPath: join(dir, 'hsms.db'),
        processLock: lock,
      }),
      /must belong to the locked society data directory/,
    );
    await assert.rejects(
      () => restoreBackup({
        file: join(dir, 'missing.hsmsbak'),
        passphrase: 'not-used',
        masterKey: null,
        dataDir: dir,
        configDir,
        vaultDir: join(dir, 'vault'),
        dbPath: join(other, 'hsms.db'),
        processLock: lock,
      }),
      /must belong to the locked society data directory/,
    );
  } finally {
    lock.release();
    await rm(dir, { recursive: true, force: true });
    await rm(other, { recursive: true, force: true });
  }
});

test('restore engine refuses a config directory not covered by the active process lock', async () => {
  const dir = await makeTempDir();
  const lockedConfigDir = join(dir, 'config');
  const otherConfigDir = join(dir, 'other-config');
  const lock = acquireProcessLock(dir, lockedConfigDir);
  try {
    await assert.rejects(
      () => restoreBackup({
        file: join(dir, 'missing.hsmsbak'),
        passphrase: 'not-used',
        masterKey: null,
        dataDir: dir,
        vaultDir: join(dir, 'vault'),
        dbPath: join(dir, 'hsms.db'),
        configDir: otherConfigDir,
        processLock: lock,
      }),
      /active society process lock is required/,
    );
    assert.equal(existsSync(join(dir, 'hsms.db')), false);
  } finally {
    lock.release();
    await rm(dir, { recursive: true, force: true });
  }
});

test('restore engine refuses direct calls without a validated active process lock', async () => {
  const dir = await makeTempDir();
  try {
    await assert.rejects(
      () => restoreBackup({
        file: join(dir, 'missing.hsmsbak'),
        passphrase: 'not-used',
        masterKey: null,
        dataDir: dir,
        vaultDir: join(dir, 'vault'),
        dbPath: join(dir, 'hsms.db'),
      }),
      /active society process lock is required/,
    );
    assert.equal(existsSync(join(dir, '.hsms-process-lock.sqlite')), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
