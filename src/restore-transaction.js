import { lstat } from 'node:fs/promises';
import { assertProcessLock } from './process-lock.js';
import {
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

async function save(journalPath, journal) {
  await writeRestoreJournal(journalPath, journal);
}

async function rollbackJournal(journalPath, journal, originalError = null) {
  if (journal.phase !== 'ROLLING_BACK' && journal.phase !== 'ROLLED_BACK') {
    journal = transitionRestoreJournal(journal, 'ROLLING_BACK');
    await save(journalPath, journal);
  }
  const failures = [];
  for (const component of [...journal.components].reverse()) {
    try {
      await rollbackRestoreComponent(component);
      const current = journal.components.find((item) => item.name === component.name);
      if (current.state !== 'RESTORED') {
        journal = transitionRestoreComponent(journal, component.name, 'RESTORED');
        await save(journalPath, journal);
      }
    } catch (error) {
      failures.push(new Error(`Could not safely roll back ${component.name}: ${error.message}`, { cause: error }));
      break;
    }
  }
  if (failures.length) {
    if (originalError) failures.unshift(originalError);
    throw new AggregateError(failures, `Restore rollback is incomplete. Preserve all files and inspect journal: ${journalPath}`);
  }
  if (journal.phase !== 'ROLLED_BACK') {
    journal = transitionRestoreJournal(journal, 'ROLLED_BACK');
    await save(journalPath, journal);
  }
  return journal;
}

async function finishCommittedJournal(journalPath, journal) {
  if (journal.phase === 'COMMITTED') {
    journal = transitionRestoreJournal(journal, 'CLEANING');
    await save(journalPath, journal);
  }
  if (journal.phase !== 'CLEANING') {
    throw new Error(`Cannot clean restore transaction in phase ${journal.phase}.`);
  }
  for (const component of journal.components) {
    await cleanupRestoreComponent(component);
  }
  journal = transitionRestoreJournal(journal, 'COMPLETE');
  await save(journalPath, journal);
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
  const existing = await lstat(journalPath).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (existing) throw new Error('A restore journal already exists at this path; refusing to overwrite recovery evidence.');
  await save(journalPath, journal);

  try {
    journal = transitionRestoreJournal(journal, 'PRESERVED');
    await save(journalPath, journal);
    for (const component of journal.components) {
      await preserveRestoreComponent(component);
      journal = transitionRestoreComponent(journal, component.name, 'PRESERVED');
      await save(journalPath, journal);
    }

    journal = transitionRestoreJournal(journal, 'INSTALLING');
    await save(journalPath, journal);
    for (const component of journal.components) {
      await installRestoreComponent(component);
      journal = transitionRestoreComponent(journal, component.name, 'INSTALLED');
      await save(journalPath, journal);
    }

    journal = transitionRestoreJournal(journal, 'VERIFYING');
    await save(journalPath, journal);
    await verifyCandidate({ journal });

    // COMMITTED is the point of no return. Cleanup failures are resumed, never rolled back.
    journal = transitionRestoreJournal(journal, 'COMMITTED');
    await save(journalPath, journal);
    return await finishCommittedJournal(journalPath, journal);
  } catch (error) {
    if (['COMMITTED', 'CLEANING', 'COMPLETE'].includes(journal.phase)) {
      throw new Error(`Restore is committed but cleanup needs recovery. Journal: ${journalPath}. ${error.message}`, { cause: error });
    }
    await rollbackJournal(journalPath, journal, error);
    throw error;
  }
}

/**
 * Recover before application configuration or SQLite is opened.
 * Pre-commit transactions are rolled back conservatively. Committed transactions only
 * resume cleanup; they are never rolled back.
 */
export async function recoverRestoreTransaction({ journalPath, processLock }) {
  const journal = await readRestoreJournal(journalPath);
  assertProcessLock(processLock, journal.target.dataDir, journal.target.configDir);
  if (journal.phase === 'COMPLETE' || journal.phase === 'ROLLED_BACK') {
    return { phase: journal.phase, transactionId: journal.transactionId, recovered: false };
  }
  if (journal.phase === 'COMMITTED' || journal.phase === 'CLEANING') {
    const completed = await finishCommittedJournal(journalPath, journal);
    return { phase: completed.phase, transactionId: completed.transactionId, recovered: true };
  }
  const rolledBack = await rollbackJournal(journalPath, journal);
  return { phase: rolledBack.phase, transactionId: rolledBack.transactionId, recovered: true };
}
