import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { assertProcessLock, getProcessLockScope } from './process-lock.js';
import {
  assertRestoreJournalPath,
  readRestoreJournal,
  RESTORE_JOURNAL_DIRNAME,
  transitionRestoreComponent,
  transitionRestoreJournal,
  writeRestoreJournal,
} from './restore-journal.js';
import {
  cleanupRestoreComponent,
  installRestoreComponent,
  preserveRestoreComponent,
  rollbackRestoreComponent,
} from './restore-engine.js';

const TERMINAL_PHASES = new Set(['COMPLETE', 'ROLLED_BACK']);

async function save(confined, journal, onStep = null) {
  await writeRestoreJournal(confined.journalPath, journal, {
    expectedDir: confined,
    onAfterRename: typeof onStep === 'function'
      ? () => emitStep(onStep, 'after-journal-rename', journal)
      : null,
  });
}

async function emitStep(onStep, step, journal) {
  if (typeof onStep === 'function') await onStep(step, journal);
}

async function saveInitialJournal(confined, journal, onStep) {
  try {
    await save(confined, journal, onStep);
  } catch (writeError) {
    // A failed write may have renamed the journal before directory fsync failed.
    // Revalidate the exact private directory, then read the final file without following links.
    let verifiedDir = null;
    try {
      verifiedDir = await assertRestoreJournalPath(confined.journalPath, journal.target.dataDir);
      if (verifiedDir.dev !== confined.dev || verifiedDir.ino !== confined.ino
        || verifiedDir.uid !== confined.uid) {
        throw new Error('Restore journal directory identity changed after the initial write failed.');
      }
      const persisted = await readRestoreJournal(confined.journalPath, { expectedDir: verifiedDir });
      if (JSON.stringify(persisted) === JSON.stringify(journal)) {
        await emitStep(onStep, 'after-journal-create', persisted);
      } else {
        // A different or unexpectedly changed journal is not proof that our candidates are unowned.
        await emitStep(onStep, 'journal-state-uncertain', { journalPath: confined.journalPath });
      }
    } catch (inspectionError) {
      // ENOENT is meaningful only after the journal directory itself was revalidated.
      if (verifiedDir && inspectionError.code === 'ENOENT') throw writeError;
      await emitStep(onStep, 'journal-state-uncertain', { journalPath: confined.journalPath });
      throw new AggregateError(
        [writeError, inspectionError],
        `Initial restore journal write failed and its installed state is uncertain; preserve staged files and inspect: ${confined.journalPath}`,
      );
    }
    throw writeError;
  }
}

async function rollbackJournal(confined, journal, originalError = null, processLock) {
  if (journal.phase !== 'ROLLING_BACK' && journal.phase !== 'ROLLED_BACK') {
    const rollingBack = transitionRestoreJournal(journal, 'ROLLING_BACK');
    await save(confined, rollingBack);
    journal = rollingBack;
  }
  const failures = [];
  for (const component of [...journal.components].reverse()) {
    try {
      assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
      await rollbackRestoreComponent(component);
      const current = journal.components.find((item) => item.name === component.name);
      if (current.state !== 'RESTORED') {
        const restored = transitionRestoreComponent(journal, component.name, 'RESTORED');
        await save(confined, restored);
        journal = restored;
      }
    } catch (error) {
      failures.push(new Error(`Could not safely roll back ${component.name}: ${error.message}`, { cause: error }));
      break;
    }
  }
  if (failures.length) {
    if (originalError) failures.unshift(originalError);
    throw new AggregateError(failures, `Restore rollback is incomplete. Preserve all files and inspect journal: ${confined.journalPath}`);
  }
  if (journal.phase !== 'ROLLED_BACK') {
    const rolledBack = transitionRestoreJournal(journal, 'ROLLED_BACK');
    await save(confined, rolledBack);
    journal = rolledBack;
  }
  return journal;
}

async function finishCommittedJournal(confined, journal, onStep = null, processLock) {
  if (journal.phase === 'COMMITTED') {
    const cleaning = transitionRestoreJournal(journal, 'CLEANING');
    await save(confined, cleaning);
    journal = cleaning;
  }
  if (journal.phase !== 'CLEANING') {
    throw new Error(`Cannot clean restore transaction in phase ${journal.phase}.`);
  }
  for (const component of journal.components) {
    assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
    await cleanupRestoreComponent(component);
    await emitStep(onStep, `after-cleanup:${component.name}`, journal);
  }
  const complete = transitionRestoreJournal(journal, 'COMPLETE');
  await save(confined, complete);
  return complete;
}

/**
 * Safely scan the locked society's private `.restore-transactions` directory without
 * modifying or deleting any file. Fails closed on symlinked/non-private directories,
 * unexpected files, malformed journals, cross-society journals, or multiple active
 * transactions.
 */
export async function inspectRestoreTransactions({ processLock }) {
  const lockedScope = getProcessLockScope(processLock);
  const journalDir = join(lockedScope.dataDir, RESTORE_JOURNAL_DIRNAME);
  let dirStat;
  try {
    dirStat = await lstat(journalDir);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return { exists: false, journalDir, active: [], terminal: [] };
    }
    throw error;
  }
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
    throw new Error('Restore journal directory must be a regular directory (not a symbolic link).');
  }
  if (process.platform !== 'win32') {
    if (typeof process.getuid === 'function' && dirStat.uid !== process.getuid()) {
      throw new Error('Restore journal directory must be owned by the current user.');
    }
    if ((dirStat.mode & 0o077) !== 0) {
      throw new Error('Restore journal directory must be private (no group or other permissions).');
    }
  }
  const canonicalDir = await realpath(journalDir);
  if (canonicalDir !== journalDir) {
    throw new Error('Restore journal directory must not traverse symbolic links.');
  }
  if (!constants.O_NOFOLLOW || (process.platform !== 'win32' && !constants.O_DIRECTORY)) {
    throw new Error('Safe directory scanning is unavailable; refusing to inspect restore journals.');
  }

  const dirHandle = await open(journalDir, constants.O_RDONLY | constants.O_NOFOLLOW | (constants.O_DIRECTORY || 0));
  let entries;
  try {
    const opened = await dirHandle.stat();
    if (!opened.isDirectory() || opened.dev !== dirStat.dev || opened.ino !== dirStat.ino) {
      throw new Error('Restore journal directory changed while scanning; refusing to continue.');
    }
    entries = (await readdir(journalDir)).sort();
  } finally {
    await dirHandle.close();
  }

  const active = [];
  const terminal = [];
  for (const name of entries) {
    const candidatePath = join(journalDir, name);
    let confined;
    try {
      confined = await assertRestoreJournalPath(candidatePath, lockedScope.dataDir);
    } catch (error) {
      throw new Error(`Unexpected or unsafe entry in ${RESTORE_JOURNAL_DIRNAME} (${name}): ${error.message}`, { cause: error });
    }
    const journal = await readRestoreJournal(confined.journalPath, { expectedDir: confined });
    assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
    const record = { confined, journal };
    if (TERMINAL_PHASES.has(journal.phase)) terminal.push(record);
    else active.push(record);
  }
  if (active.length > 1) {
    throw new Error(`Multiple active restore transactions found in ${RESTORE_JOURNAL_DIRNAME}; refusing to guess which transaction to recover.`);
  }
  return { exists: true, journalDir, active, terminal };
}

/**
 * Refuse to start a new restore when an active, malformed, unknown, or ambiguous
 * transaction already exists under the locked society data directory.
 */
export async function assertNoActiveRestoreTransaction({ processLock }) {
  const scan = await inspectRestoreTransactions({ processLock });
  if (scan.active.length > 0) {
    const [{ journal, confined }] = scan.active;
    throw new Error(`An active restore transaction (${journal.transactionId}, phase ${journal.phase}) must be recovered before starting a new restore. Journal: ${confined.journalPath}`);
  }
  return scan;
}

/**
 * Execute a fully staged restore component plan. Every filesystem mutation is followed by
 * a durable journal update; a failure before COMMITTED triggers a reverse-order rollback.
 * verifyCandidate must perform the application-specific DB integrity/audit checks.
 * Optional onStep is used internally by fault-injection tests to simulate interruptions.
 */
export async function executeRestoreTransaction({ journalPath, journal: initialJournal, verifyCandidate, processLock, onStep = null }) {
  if (typeof verifyCandidate !== 'function') {
    throw new Error('A candidate verification callback is required before a restore can commit.');
  }
  let journal = initialJournal;
  assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
  const confined = await assertRestoreJournalPath(journalPath, journal.target.dataDir);
  const existing = await lstat(confined.journalPath).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (existing) throw new Error('A restore journal already exists at this path; refusing to overwrite recovery evidence.');
  await saveInitialJournal(confined, journal, onStep);
  await emitStep(onStep, 'after-journal-create', journal);

  try {
    const preservedPhase = transitionRestoreJournal(journal, 'PRESERVED');
    await save(confined, preservedPhase);
    journal = preservedPhase;
    for (const component of journal.components) {
      assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
      await preserveRestoreComponent(component);
      await emitStep(onStep, `after-preserve-fs:${component.name}`, journal);
      const next = transitionRestoreComponent(journal, component.name, 'PRESERVED');
      await save(confined, next);
      journal = next;
    }

    const installingPhase = transitionRestoreJournal(journal, 'INSTALLING');
    await save(confined, installingPhase);
    journal = installingPhase;
    for (const component of journal.components) {
      assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
      await installRestoreComponent(component);
      await emitStep(onStep, `after-install-fs:${component.name}`, journal);
      const next = transitionRestoreComponent(journal, component.name, 'INSTALLED');
      await save(confined, next);
      journal = next;
    }

    const verifyingPhase = transitionRestoreJournal(journal, 'VERIFYING');
    await save(confined, verifyingPhase);
    journal = verifyingPhase;
    assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
    await emitStep(onStep, 'before-verify', journal);
    await verifyCandidate({ journal });
    assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);

    // COMMITTED is the point of no return. Cleanup failures are resumed, never rolled back.
    assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
    await emitStep(onStep, 'before-commit-save', journal);
    assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
    const committed = transitionRestoreJournal(journal, 'COMMITTED');
    await save(confined, committed);
    journal = committed;
    await emitStep(onStep, 'after-commit-save', journal);
    return await finishCommittedJournal(confined, journal, onStep, processLock);
  } catch (error) {
    if (['COMMITTED', 'CLEANING', 'COMPLETE'].includes(journal.phase)) {
      throw new Error(`Restore is committed but cleanup needs recovery. Journal: ${confined.journalPath}. ${error.message}`, { cause: error });
    }
    await rollbackJournal(confined, journal, error, processLock);
    throw error;
  }
}

/**
 * Recover one explicit journal before application configuration or SQLite is opened.
 * Pre-commit transactions are rolled back conservatively. Committed transactions only
 * resume cleanup; they are never rolled back.
 */
export async function recoverRestoreTransaction({ journalPath, processLock }) {
  const lockedScope = getProcessLockScope(processLock);
  const confined = await assertRestoreJournalPath(journalPath, lockedScope.dataDir);
  const journal = await readRestoreJournal(confined.journalPath, { expectedDir: confined });
  assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
  if (TERMINAL_PHASES.has(journal.phase)) {
    return { phase: journal.phase, transactionId: journal.transactionId, recovered: false };
  }
  if (journal.phase === 'COMMITTED' || journal.phase === 'CLEANING') {
    const completed = await finishCommittedJournal(confined, journal, null, processLock);
    return { phase: completed.phase, transactionId: completed.transactionId, recovered: true };
  }
  const rolledBack = await rollbackJournal(confined, journal, null, processLock);
  return { phase: rolledBack.phase, transactionId: rolledBack.transactionId, recovered: true };
}

/**
 * Discover and recover any single unambiguous active restore transaction before loading
 * mutable configuration or opening SQLite. Terminal COMPLETE/ROLLED_BACK journals are
 * left untouched as audit evidence.
 */
export async function recoverPendingRestoreTransactions({ processLock }) {
  const scan = await inspectRestoreTransactions({ processLock });
  if (scan.active.length === 0) {
    return { recovered: false, active: false, phase: null, transactionId: null, journalPath: null };
  }
  const [{ confined }] = scan.active;
  const result = await recoverRestoreTransaction({ journalPath: confined.journalPath, processLock });
  return { ...result, active: true, journalPath: confined.journalPath };
}
