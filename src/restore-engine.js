import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

async function pathInfo(path) {
  try {
    const info = await lstat(path);
    if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory())) {
      throw new Error(`Restore component is not a regular file or directory: ${path}`);
    }
    return info;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function hashFile(path) {
  if (!constants.O_NOFOLLOW) throw new Error('No-follow file opening is unavailable; refusing to fingerprint restore component.');
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error(`Restore component changed type while fingerprinting: ${path}`);
    const hash = createHash('sha256');
    const buffer = Buffer.alloc(64 * 1024);
    let position = 0;
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
      if (!bytesRead) break;
      hash.update(buffer.subarray(0, bytesRead));
      position += bytesRead;
    }
    return hash.digest('hex');
  } finally {
    await handle.close();
  }
}

function addField(hash, value) {
  const bytes = Buffer.from(value, 'utf8');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(bytes.length);
  hash.update(length);
  hash.update(bytes);
}

async function hashDirectory(path) {
  const hash = createHash('sha256');
  async function visit(directory, prefix) {
    const names = (await readdir(directory)).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    for (const name of names) {
      const child = resolve(directory, name);
      const relativeName = prefix ? `${prefix}/${name}` : name;
      const info = await pathInfo(child);
      if (!info) throw new Error(`Restore component changed while fingerprinting: ${child}`);
      addField(hash, relativeName);
      if (info.isDirectory()) {
        addField(hash, 'directory');
        await visit(child, relativeName);
      } else {
        addField(hash, 'file');
        addField(hash, await hashFile(child));
      }
    }
  }
  await visit(path, '');
  return hash.digest('hex');
}

/** Deterministic SHA-256 for a regular file or a directory tree; absent paths return null. */
export async function fingerprintRestorePath(path) {
  const target = resolve(path);
  const info = await pathInfo(target);
  if (!info) return null;
  return info.isDirectory() ? hashDirectory(target) : hashFile(target);
}

async function assertPathFingerprint(path, expected, label) {
  const actual = await fingerprintRestorePath(path);
  if (expected === null ? actual !== null : actual !== expected) {
    throw new Error(`${label} does not match the restore journal fingerprint: ${path}`);
  }
  return actual;
}

async function syncDirectory(path) {
  const handle = await open(dirname(resolve(path)), constants.O_RDONLY | (constants.O_DIRECTORY || 0));
  try { await handle.sync(); } finally { await handle.close(); }
}

function validateComponent(component) {
  if (!component || typeof component !== 'object') throw new Error('Restore component plan is required.');
  const paths = ['target', 'staged', 'rollback'].map((key) => resolve(component[key] || ''));
  if (paths.some((path) => !path || path === resolve('.'))
    || new Set(paths).size !== 3
    || paths.some((path) => dirname(path) !== dirname(paths[0]))) {
    throw new Error('Restore component paths must be distinct sibling paths.');
  }
  if (typeof component.priorExists !== 'boolean' || typeof component.candidateExists !== 'boolean'
    || (component.priorExists ? !/^[a-f0-9]{64}$/.test(component.priorSha256 || '') : component.priorSha256 !== null)
    || (component.candidateExists ? !/^[a-f0-9]{64}$/.test(component.candidateSha256 || '') : component.candidateSha256 !== null)) {
    throw new Error('Restore component fingerprints are invalid.');
  }
  return { target: paths[0], staged: paths[1], rollback: paths[2] };
}

/**
 * Preserve the previous generation at a destination-local sibling path.
 * Safe to retry after a crash between rename and journal update.
 */
export async function preserveRestoreComponent(component) {
  const paths = validateComponent(component);
  await assertPathFingerprint(paths.staged, component.candidateExists ? component.candidateSha256 : null, 'Staged candidate');
  const rollbackHash = await fingerprintRestorePath(paths.rollback);
  if (component.priorExists) {
    if (rollbackHash === component.priorSha256) {
      await assertPathFingerprint(paths.target, null, 'Preserved target');
      await syncDirectory(paths.target);
      return { preserved: true, alreadyApplied: true };
    }
    if (rollbackHash !== null) throw new Error('Rollback path contains an unknown generation; refusing to overwrite it.');
    await assertPathFingerprint(paths.target, component.priorSha256, 'Live prior generation');
    await rename(paths.target, paths.rollback);
    await syncDirectory(paths.target);
  } else {
    await assertPathFingerprint(paths.target, null, 'Previously absent target');
    if (rollbackHash !== null) throw new Error('Unexpected rollback path for a previously absent component.');
  }
  return { preserved: true, alreadyApplied: false };
}

/**
 * Install a staged candidate after preservation. Candidate absence is an explicit operation,
 * used for stale SQLite WAL/SHM sidecars that must not survive the restored database.
 */
export async function installRestoreComponent(component) {
  const paths = validateComponent(component);
  if (component.priorExists) await assertPathFingerprint(paths.rollback, component.priorSha256, 'Rollback generation');
  else await assertPathFingerprint(paths.rollback, null, 'Unexpected rollback generation');

  const targetHash = await fingerprintRestorePath(paths.target);
  if (component.candidateExists) {
    if (targetHash === component.candidateSha256) {
      await assertPathFingerprint(paths.staged, null, 'Consumed staged candidate');
      await syncDirectory(paths.target);
      return { installed: true, alreadyApplied: true };
    }
    if (targetHash !== null) throw new Error('Install target contains an unknown generation; refusing to overwrite it.');
    await assertPathFingerprint(paths.staged, component.candidateSha256, 'Staged candidate');
    await rename(paths.staged, paths.target);
  } else {
    await assertPathFingerprint(paths.staged, null, 'Absent candidate staging path');
    if (targetHash !== null) throw new Error('Expected target to be absent for this component; refusing to remove unknown data.');
  }
  await syncDirectory(paths.target);
  return { installed: true, alreadyApplied: false };
}

/** Restore the previous generation. Safe to retry after interruption at either rename boundary. */
export async function rollbackRestoreComponent(component) {
  const paths = validateComponent(component);
  const targetHash = await fingerprintRestorePath(paths.target);
  const rollbackHash = await fingerprintRestorePath(paths.rollback);
  if (component.priorExists ? (rollbackHash !== null && rollbackHash !== component.priorSha256) : rollbackHash !== null) {
    throw new Error('Rollback copy does not match the recorded prior generation; refusing to modify the target.');
  }

  // If prior and candidate bytes are identical, a PREPARED transaction has not
  // installed anything yet. With no rollback copy, preserve the live target as prior.
  const targetIsUnmovedPrior = component.priorExists
    && targetHash === component.priorSha256
    && rollbackHash === null;
  if (component.candidateExists && targetHash === component.candidateSha256 && !targetIsUnmovedPrior) {
    await rm(paths.target, { recursive: true, force: false });
  } else if (targetHash !== null && !targetIsUnmovedPrior) {
    throw new Error('Rollback target contains an unknown generation; refusing to delete it.');
  }

  if (component.priorExists) {
    if (rollbackHash === component.priorSha256) {
      await assertPathFingerprint(paths.target, null, 'Rollback destination');
      await rename(paths.rollback, paths.target);
      await syncDirectory(paths.target);
    } else if (rollbackHash === null) {
      await assertPathFingerprint(paths.target, component.priorSha256, 'Already restored prior generation');
    } else {
      throw new Error('Rollback copy does not match the recorded prior generation.');
    }
  } else {
    await assertPathFingerprint(paths.target, null, 'Previously absent target after rollback');
    if (rollbackHash !== null) throw new Error('Unexpected rollback data for a previously absent component.');
  }
  await syncDirectory(paths.target);
  return { restored: true };
}

/** Remove rollback copies only after the caller has durably recorded COMMITTED/CLEANING. */
export async function cleanupRestoreComponent(component) {
  const paths = validateComponent(component);
  await assertPathFingerprint(paths.target, component.candidateExists ? component.candidateSha256 : null, 'Committed candidate');
  if (component.priorExists) {
    const rollbackHash = await fingerprintRestorePath(paths.rollback);
    if (rollbackHash === component.priorSha256) {
      await rm(paths.rollback, { recursive: true, force: false });
      await syncDirectory(paths.rollback);
    } else if (rollbackHash !== null) {
      throw new Error('Rollback copy does not match the recorded prior generation; refusing cleanup.');
    }
    // An absent rollback path means a previous cleanup attempt already completed.
    await syncDirectory(paths.rollback);
  } else {
    await assertPathFingerprint(paths.rollback, null, 'Unexpected rollback generation');
  }
  const stagedHash = await fingerprintRestorePath(paths.staged);
  if (stagedHash !== null) {
    if (!component.candidateExists || stagedHash !== component.candidateSha256) {
      throw new Error('Staging path contains an unknown generation; refusing cleanup.');
    }
    await rm(paths.staged, { recursive: true, force: false });
    await syncDirectory(paths.staged);
  }
  return { cleaned: true };
}

/** Report only the known on-disk generations; unknown or ambiguous states fail closed. */
export async function inspectRestoreComponent(component) {
  const paths = validateComponent(component);
  const [target, staged, rollback] = await Promise.all([
    fingerprintRestorePath(paths.target),
    fingerprintRestorePath(paths.staged),
    fingerprintRestorePath(paths.rollback),
  ]);
  const prior = component.priorExists ? component.priorSha256 : null;
  const candidate = component.candidateExists ? component.candidateSha256 : null;
  const matches = (actual, expected) => actual === expected;
  const states = [];
  if (matches(target, prior) && matches(staged, candidate) && rollback === null) states.push('PENDING');
  if (target === null && matches(staged, candidate) && matches(rollback, prior)) states.push('PRESERVED');
  if (matches(target, candidate) && staged === null && matches(rollback, prior)) states.push('INSTALLED');
  if (matches(target, prior) && rollback === null) states.push('RESTORED');
  if (states.length === 0) throw new Error('Restore component paths contain an unknown or ambiguous generation; manual recovery is required.');
  return { states, target, staged, rollback };
}
