import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readFile, rename, rm } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

export const RESTORE_JOURNAL_VERSION = 1;
export const RESTORE_PHASES = Object.freeze([
  'PREPARED', 'PRESERVED', 'INSTALLING', 'VERIFYING', 'COMMITTED',
  'CLEANING', 'COMPLETE', 'ROLLING_BACK', 'ROLLED_BACK',
]);

const NEXT_PHASES = Object.freeze({
  PREPARED: ['PRESERVED', 'ROLLING_BACK'],
  PRESERVED: ['INSTALLING', 'ROLLING_BACK'],
  INSTALLING: ['VERIFYING', 'ROLLING_BACK'],
  VERIFYING: ['COMMITTED', 'ROLLING_BACK'],
  COMMITTED: ['CLEANING'],
  CLEANING: ['COMPLETE'],
  COMPLETE: [],
  ROLLING_BACK: ['ROLLED_BACK'],
  ROLLED_BACK: [],
});
const HASH = /^[a-f0-9]{64}$/;
const ID = /^[a-f0-9]{32}$/;
const MAX_JOURNAL_BYTES = 64 * 1024;
const COMPONENT_STATES = ['PENDING', 'PRESERVED', 'INSTALLED', 'RESTORED'];

function hasOnlyKeys(value, allowed) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every((key) => allowed.includes(key));
}

function isIsoDate(value) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return false;
  try { return new Date(value).toISOString() === value; } catch { return false; }
}

/** Validate the non-secret, versioned metadata needed to resume or roll back a restore. */
export function validateRestoreJournal(journal) {
  if (!journal || typeof journal !== 'object' || Array.isArray(journal)) {
    throw new Error('Restore journal must be an object.');
  }
  if (!hasOnlyKeys(journal, ['version', 'transactionId', 'phase', 'createdAt', 'updatedAt', 'target', 'candidate', 'components'])) {
    throw new Error('Restore journal contains unsupported fields.');
  }
  if (journal.version !== RESTORE_JOURNAL_VERSION) throw new Error('Unsupported restore journal version.');
  if (typeof journal.transactionId !== 'string' || !ID.test(journal.transactionId)) {
    throw new Error('Restore journal transaction ID is invalid.');
  }
  if (!RESTORE_PHASES.includes(journal.phase)) throw new Error('Restore journal phase is invalid.');
  if (!isIsoDate(journal.createdAt) || !isIsoDate(journal.updatedAt) || journal.updatedAt < journal.createdAt) {
    throw new Error('Restore journal timestamps are invalid.');
  }
  const target = journal.target;
  if (!hasOnlyKeys(target, ['dataDir', 'configDir'])
    || typeof target.dataDir !== 'string' || !isAbsolute(target.dataDir)
    || typeof target.configDir !== 'string' || !isAbsolute(target.configDir)) {
    throw new Error('Restore journal target paths must be absolute.');
  }
  const candidate = journal.candidate;
  if (!hasOnlyKeys(candidate, ['backupSha256', 'databaseSha256', 'vaultInventorySha256', 'configInventorySha256'])
    || !HASH.test(candidate.backupSha256 || '')
    || !HASH.test(candidate.databaseSha256 || '')
    || !HASH.test(candidate.vaultInventorySha256 || '')
    || !HASH.test(candidate.configInventorySha256 || '')) {
    throw new Error('Restore journal candidate fingerprints are invalid.');
  }
  if (!Array.isArray(journal.components) || journal.components.length === 0) {
    throw new Error('Restore journal requires a non-empty component plan.');
  }
  const names = new Set();
  const allPaths = new Set();
  for (const component of journal.components) {
    if (!hasOnlyKeys(component, ['name', 'target', 'staged', 'rollback', 'priorExists', 'priorSha256', 'candidateExists', 'candidateSha256', 'state'])) {
      throw new Error('Restore journal component contains unsupported fields.');
    }
    if (typeof component.name !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(component.name) || names.has(component.name)) {
      throw new Error('Restore journal component name is invalid or duplicated.');
    }
    names.add(component.name);
    const paths = [component.target, component.staged, component.rollback];
    if (paths.some((path) => typeof path !== 'string' || !isAbsolute(path))) {
      throw new Error(`Restore journal component paths must be absolute: ${component.name}.`);
    }
    if (new Set(paths).size !== paths.length || paths.some((path) => resolve(path) !== path || dirname(path) !== dirname(component.target))) {
      throw new Error(`Restore journal component paths must be normalized, distinct siblings: ${component.name}.`);
    }
    for (const path of paths) {
      if (allPaths.has(path)) throw new Error('Restore journal component paths must not overlap.');
      allPaths.add(path);
    }
    const withinRoot = [target.dataDir, target.configDir].some((root) => {
      const rel = relative(root, component.target);
      return rel !== '' && rel !== '..' && !rel.startsWith(`..${process.platform === 'win32' ? '\\\\' : '/'}`) && !isAbsolute(rel);
    });
    if (!withinRoot) throw new Error(`Restore component target is outside the locked society directories: ${component.name}.`);
    if (typeof component.priorExists !== 'boolean'
      || (component.priorExists ? !HASH.test(component.priorSha256 || '') : component.priorSha256 !== null)
      || typeof component.candidateExists !== 'boolean'
      || (component.candidateExists ? !HASH.test(component.candidateSha256 || '') : component.candidateSha256 !== null)
      || !COMPONENT_STATES.includes(component.state)) {
      throw new Error(`Restore journal component fingerprints or state are invalid: ${component.name}.`);
    }
  }
  const states = journal.components.map((component) => component.state);
  const phaseStates = {
    PREPARED: ['PENDING'],
    PRESERVED: ['PENDING', 'PRESERVED'],
    INSTALLING: ['PRESERVED', 'INSTALLED'],
    VERIFYING: ['INSTALLED'],
    COMMITTED: ['INSTALLED'],
    CLEANING: ['INSTALLED'],
    COMPLETE: ['INSTALLED'],
    ROLLING_BACK: COMPONENT_STATES,
    ROLLED_BACK: ['RESTORED'],
  };
  if (states.some((state) => !phaseStates[journal.phase].includes(state))) {
    throw new Error(`Restore component states are inconsistent with transaction phase ${journal.phase}.`);
  }
  return journal;
}

/**
 * Create the initial PREPARED record. Fingerprints are hashes only; never put secrets or
 * document contents in a restore journal.
 */
export function createRestoreJournal({ transactionId = randomBytes(16).toString('hex'), target, candidate, components, now = new Date() }) {
  if (typeof target?.dataDir !== 'string' || !target.dataDir
    || typeof target?.configDir !== 'string' || !target.configDir) {
    throw new Error('Restore journal target directories are required.');
  }
  const timestamp = now.toISOString();
  return validateRestoreJournal({
    version: RESTORE_JOURNAL_VERSION,
    transactionId,
    phase: 'PREPARED',
    createdAt: timestamp,
    updatedAt: timestamp,
    target: { dataDir: resolve(target.dataDir), configDir: resolve(target.configDir) },
    candidate: {
      backupSha256: candidate?.backupSha256,
      databaseSha256: candidate?.databaseSha256,
      vaultInventorySha256: candidate?.vaultInventorySha256,
      configInventorySha256: candidate?.configInventorySha256,
    },
    components: (components || []).map((component) => ({
      name: component.name,
      target: resolve(component.target),
      staged: resolve(component.staged),
      rollback: resolve(component.rollback),
      priorExists: component.priorExists,
      priorSha256: component.priorExists ? component.priorSha256 : null,
      candidateExists: component.candidateExists,
      candidateSha256: component.candidateExists ? component.candidateSha256 : null,
      state: 'PENDING',
    })),
  });
}

/** Return a new journal at the next permitted phase; never mutate the caller's record. */
export function transitionRestoreJournal(journal, nextPhase, now = new Date()) {
  validateRestoreJournal(journal);
  if (!NEXT_PHASES[journal.phase]?.includes(nextPhase)) {
    throw new Error(`Invalid restore journal transition: ${journal.phase} -> ${nextPhase}.`);
  }
  if (nextPhase === 'INSTALLING' && journal.components.some((component) => component.state !== 'PRESERVED')) {
    throw new Error('Every restore component must be preserved before installation begins.');
  }
  if (['VERIFYING', 'COMMITTED'].includes(nextPhase)
    && journal.components.some((component) => component.state !== 'INSTALLED')) {
    throw new Error('Every restore component must be installed before candidate verification or commit.');
  }
  if (nextPhase === 'ROLLED_BACK' && journal.components.some((component) => component.state !== 'RESTORED')) {
    throw new Error('Every restore component must be restored before rollback is complete.');
  }
  const updatedAt = now.toISOString();
  if (updatedAt < journal.updatedAt) throw new Error('Restore journal time cannot move backwards.');
  return validateRestoreJournal({ ...journal, phase: nextPhase, updatedAt });
}

/** Update one component's durable progress marker without mutating the existing journal. */
export function transitionRestoreComponent(journal, name, nextState, now = new Date()) {
  validateRestoreJournal(journal);
  const index = journal.components.findIndex((component) => component.name === name);
  if (index < 0) throw new Error(`Unknown restore component: ${name}.`);
  const current = journal.components[index].state;
  const permitted = (current === 'PENDING' && journal.phase === 'PRESERVED' && nextState === 'PRESERVED')
    || (current === 'PRESERVED' && journal.phase === 'INSTALLING' && nextState === 'INSTALLED')
    || (journal.phase === 'ROLLING_BACK' && ['PENDING', 'PRESERVED', 'INSTALLED'].includes(current) && nextState === 'RESTORED');
  if (!permitted) {
    throw new Error(`Invalid component transition for ${name}: ${current} -> ${nextState} during ${journal.phase}.`);
  }
  const updatedAt = now.toISOString();
  if (updatedAt < journal.updatedAt) throw new Error('Restore journal time cannot move backwards.');
  const components = journal.components.map((component, i) => i === index ? { ...component, state: nextState } : component);
  return validateRestoreJournal({ ...journal, components, updatedAt });
}

/**
 * Atomically replace a journal file: write+fsync a private sibling temp file, rename it,
 * then fsync the containing directory. The parent directory must already exist.
 */
export async function writeRestoreJournal(journalPath, journal) {
  validateRestoreJournal(journal);
  const targetPath = resolve(journalPath);
  const directory = dirname(targetPath);
  const name = basename(targetPath);
  const info = await lstat(targetPath).catch((err) => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });
  if (info && (info.isSymbolicLink() || !info.isFile())) {
    throw new Error('Restore journal path is not a regular file; refusing to replace it.');
  }

  const temporaryPath = join(directory, `.${name}.${randomBytes(12).toString('hex')}.tmp`);
  let handle;
  try {
    handle = await open(temporaryPath, 'wx', 0o600);
    await handle.writeFile(JSON.stringify(journal));
    await handle.sync();
    await handle.close();
    handle = null;
    await rename(temporaryPath, targetPath);
    const directoryHandle = await open(directory, constants.O_RDONLY | (constants.O_DIRECTORY || 0));
    try {
      await directoryHandle.sync();
    } finally {
      await directoryHandle.close();
    }
  } catch (err) {
    try { await handle?.close(); } catch {}
    try { await rm(temporaryPath, { force: true }); } catch {}
    throw err;
  }
}

/** Read a bounded journal without following a symbolic link. */
export async function readRestoreJournal(journalPath) {
  const targetPath = resolve(journalPath);
  if (!constants.O_NOFOLLOW) throw new Error('No-follow file opening is unavailable; refusing to read the restore journal.');
  let handle;
  try {
    handle = await open(targetPath, constants.O_RDONLY | constants.O_NOFOLLOW);
    const info = await handle.stat();
    if (!info.isFile()) throw new Error('Restore journal is not a regular file.');
    if (info.size > MAX_JOURNAL_BYTES) throw new Error('Restore journal exceeds the size limit.');
    const buffer = Buffer.alloc(MAX_JOURNAL_BYTES + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > MAX_JOURNAL_BYTES) throw new Error('Restore journal exceeds the size limit.');
    const parsed = JSON.parse(buffer.subarray(0, bytesRead).toString('utf8'));
    return validateRestoreJournal(parsed);
  } catch (err) {
    if (err.code === 'ELOOP') throw new Error('Restore journal is not a regular file.');
    if (err instanceof SyntaxError) throw new Error(`Restore journal is unreadable or malformed: ${err.message}`);
    throw err;
  } finally {
    await handle?.close();
  }
}
