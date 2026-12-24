import { lstat } from 'node:fs/promises';
import { assertProcessLock, getProcessLockScope } from './process-lock.js';
import {
  assertRestoreJournalPath,
  readRestoreJournal,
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

async function save(confined, journal) {
  await writeRestoreJournal(confined.journalPath, journal, { expectedDir: confined });
}

async function rollbackJournal(confined, journal, originalError = null) {
  if (journal.phase !== 'ROLLING_BACK' && journal.phase !== 'ROLLED_BACK') {
    journal = transitionRestoreJournal(journal, 'ROLLING_BACK');
    await save(confined, journal);
  }
  const failures = [];
  for (const component of [...journal.components].reverse()) {
    try {
      await rollbackRestoreComponent(component);
      const current = journal.components.find((item) => item.name === component.name);
      if (current.state !== 'RESTORED') {
        journal = transitionRestoreComponent(journal, component.name, 'RESTORED');
        await save(confined, journal);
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
    journal = transitionRestoreJournal(journal, 'ROLLED_BACK');
    await save(confined, journal);
  }
  return journal;
}

async function finishCommittedJournal(confined, journal) {
  if (journal.phase === 'COMMITTED') {
    journal = transitionRestoreJournal(journal, 'CLEANING');
    await save(confined, journal);
  }
  if (journal.phase !== 'CLEANING') {
    throw new Error(`Cannot clean restore transaction in phase ${journal.phase}.`);
  }
  for (const component of journal.components) {
    await cleanupRestoreComponent(component);
  }
  journal = transitionRestoreJournal(journal, 'COMPLETE');
  await save(confined, journal);
  return journal;
}

/**
 * Execute a fully staged restore component plan. Every filesystem mutation is followed by
 * a durable journal update; a failure before COMMITTED triggers a reverse-order rollback.
 * verifyCandidate must perform the application-specific DB integrity/audit checks.
 */
export async function executeRestoreTransaction({ journalPath, journal: initialJournal, verifyCandidate, processLock }) {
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
  await save(confined, journal);

  try {
    journal = transitionRestoreJournal(journal, 'PRESERVED');
    await save(confined, journal);
    for (const component of journal.components) {
      await preserveRestoreComponent(component);
      journal = transitionRestoreComponent(journal, component.name, 'PRESERVED');
      await save(confined, journal);
    }

    journal = transitionRestoreJournal(journal, 'INSTALLING');
    await save(confined, journal);
    for (const component of journal.components) {
      await installRestoreComponent(component);
      journal = transitionRestoreComponent(journal, component.name, 'INSTALLED');
      await save(confined, journal);
    }

    journal = transitionRestoreJournal(journal, 'VERIFYING');
    await save(confined, journal);
    await verifyCandidate({ journal });

    // COMMITTED is the point of no return. Cleanup failures are resumed, never rolled back.
    const committed = transitionRestoreJournal(journal, 'COMMITTED');
    await save(confined, committed);
    journal = committed;
    return await finishCommittedJournal(confined, journal);
  } catch (error) {
    if (['COMMITTED', 'CLEANING', 'COMPLETE'].includes(journal.phase)) {
      throw new Error(`Restore is committed but cleanup needs recovery. Journal: ${confined.journalPath}. ${error.message}`, { cause: error });
    }
    await rollbackJournal(confined, journal, error);
    throw error;
  }
}

/**
 * Recover before application configuration or SQLite is opened.
 * Pre-commit transactions are rolled back conservatively. Committed transactions only
 * resume cleanup; they are never rolled back.
 */
export async function recoverRestoreTransaction({ journalPath, processLock }) {
  const lockedScope = getProcessLockScope(processLock);
  const confined = await assertRestoreJournalPath(journalPath, lockedScope.dataDir);
  const journal = await readRestoreJournal(confined.journalPath, { expectedDir: confined });
  assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
  if (journal.phase === 'COMPLETE' || journal.phase === 'ROLLED_BACK') {
    return { phase: journal.phase, transactionId: journal.transactionId, recovered: false };
  }
  if (journal.phase === 'COMMITTED' || journal.phase === 'CLEANING') {
    const completed = await finishCommittedJournal(confined, journal);
    return { phase: completed.phase, transactionId: completed.transactionId, recovered: true };
  }
  const rolledBack = await rollbackJournal(confined, journal);
  return { phase: rolledBack.phase, transactionId: rolledBack.transactionId, recovered: true };
}
