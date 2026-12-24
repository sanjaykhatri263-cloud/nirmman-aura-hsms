import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cleanupRestoreComponent,
  fingerprintRestorePath,
  inspectRestoreComponent,
  installRestoreComponent,
  preserveRestoreComponent,
  rollbackRestoreComponent,
} from '../src/restore-engine.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'restore-engine-'));
  const target = join(root, 'live.bin');
  const staged = join(root, '.live.bin.candidate');
  const rollback = join(root, '.live.bin.rollback');
  await writeFile(target, 'previous generation');
  await writeFile(staged, 'candidate generation');
  const component = {
    name: 'database',
    target,
    staged,
    rollback,
    priorExists: true,
    priorSha256: await fingerprintRestorePath(target),
    candidateExists: true,
    candidateSha256: await fingerprintRestorePath(staged),
  };
  return { root, component };
}

test('component cutover preserves, installs and commits with retry-safe operations', async () => {
  const { root, component } = await fixture();
  try {
    assert.equal((await preserveRestoreComponent(component)).alreadyApplied, false);
    assert.equal((await preserveRestoreComponent(component)).alreadyApplied, true);
    assert.equal((await inspectRestoreComponent(component)).states.includes('PRESERVED'), true);
    assert.equal((await installRestoreComponent(component)).alreadyApplied, false);
    assert.equal((await installRestoreComponent(component)).alreadyApplied, true);
    assert.equal(await readFile(component.target, 'utf8'), 'candidate generation');
    await cleanupRestoreComponent(component);
    await assert.rejects(() => readFile(component.rollback), { code: 'ENOENT' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('rollback restores old bytes after candidate installation and is retry-safe', async () => {
  const { root, component } = await fixture();
  try {
    await preserveRestoreComponent(component);
    await installRestoreComponent(component);
    await rollbackRestoreComponent(component);
    await rollbackRestoreComponent(component);
    assert.equal(await readFile(component.target, 'utf8'), 'previous generation');
    await assert.rejects(() => readFile(component.rollback), { code: 'ENOENT' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('candidate absence removes stale sidecar only after preserving its previous bytes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'restore-engine-'));
  const target = join(root, 'hsms.db-wal');
  const staged = join(root, '.hsms.db-wal.candidate');
  const rollback = join(root, '.hsms.db-wal.rollback');
  try {
    await writeFile(target, 'old WAL');
    const component = {
      name: 'sqlite-wal', target, staged, rollback,
      priorExists: true, priorSha256: await fingerprintRestorePath(target),
      candidateExists: false, candidateSha256: null,
    };
    await preserveRestoreComponent(component);
    await installRestoreComponent(component);
    assert.equal(await fingerprintRestorePath(target), null);
    await rollbackRestoreComponent(component);
    assert.equal(await readFile(target, 'utf8'), 'old WAL');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('previously absent components are installed and removed on rollback', async () => {
  const root = await mkdtemp(join(tmpdir(), 'restore-engine-'));
  const target = join(root, 'vault');
  const staged = join(root, '.vault.candidate');
  const rollback = join(root, '.vault.rollback');
  try {
    await mkdir(staged);
    await writeFile(join(staged, 'doc.bin'), 'encrypted bytes');
    const component = {
      name: 'vault', target, staged, rollback,
      priorExists: false, priorSha256: null,
      candidateExists: true, candidateSha256: await fingerprintRestorePath(staged),
    };
    await preserveRestoreComponent(component);
    await installRestoreComponent(component);
    await rollbackRestoreComponent(component);
    assert.equal(await fingerprintRestorePath(target), null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('directory fingerprints are deterministic and reject symbolic links', async () => {
  const root = await mkdtemp(join(tmpdir(), 'restore-engine-'));
  try {
    const tree = join(root, 'tree');
    await mkdir(join(tree, 'nested'), { recursive: true });
    await writeFile(join(tree, 'nested', 'a.txt'), 'alpha');
    const first = await fingerprintRestorePath(tree);
    assert.equal(await fingerprintRestorePath(tree), first);
    await symlink(join(tree, 'nested', 'a.txt'), join(tree, 'link'));
    await assert.rejects(() => fingerprintRestorePath(tree), /not a regular file or directory/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('unknown bytes are never overwritten or removed by preserve, install or rollback', async () => {
  const { root, component } = await fixture();
  try {
    await writeFile(component.rollback, 'unknown');
    await assert.rejects(() => preserveRestoreComponent(component), /unknown generation/);
    await rm(component.rollback);
    await writeFile(component.target, 'unexpected live bytes');
    await assert.rejects(() => preserveRestoreComponent(component), /does not match/);
    assert.equal(await readFile(component.target, 'utf8'), 'unexpected live bytes');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
