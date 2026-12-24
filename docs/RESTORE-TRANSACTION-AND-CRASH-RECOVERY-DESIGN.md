# Restore Transaction and Crash-Recovery Design

**Status:** Engineering design proposal only. No restore code is changed by this document.  
**Parent:** `security/restore-master-key-preflight` at `f4e7d93499295fd8f15aba872530d6183a47fcb7`  
**Risk addressed:** a restore can currently replace the database successfully and then fail while replacing the vault or configuration, leaving a mixed-generation society.

## 1. Current verified architecture

The current restore implementation in `src/backup.js` verifies the archive and master-key fingerprint, optionally creates a pre-restore backup, stages files under `dataDir/.restore-*`, then performs separate destructive operations:

1. remove database WAL and SHM;
2. remove live database and rename staged database into place;
3. remove live vault and rename staged vault into place;
4. copy archived configuration files into `configDir`.

These steps are not one atomic filesystem operation. `src/server.js` calls `createApp(config)`; `createApp()` in `src/app.js` opens and migrates SQLite. Therefore interrupted-restore recovery must run in `src/server.js` before `createApp()` can open the database.

Configuration is loaded by `loadConfig()` before app creation. In particular, `society.json` and `rules.json` are read from `configDir`. Recovery must happen before loading configuration if the restore transaction can change those files. Startup ordering must be redesigned carefully so the recovery journal can be located from environment-derived paths without trusting partially restored configuration.

## 2. Goals and non-goals

### Goals

- Never report restore success while DB, vault and archived configuration are from different generations.
- Preserve the complete pre-restore generation until the candidate generation is validated and committed.
- Recover deterministically after process termination at any transaction boundary.
- Make recovery idempotent: repeat execution converges to the same complete generation.
- Refuse startup when journal state, path ownership, checksums or recovery outcome are ambiguous.
- Support `dataDir` and `configDir` on different filesystems.
- Preserve unrelated configuration files, matching current overlay semantics.
- Keep master-key preflight before any live mutation.
- Prevent concurrent server and restore processes from operating on the same society data.

### Non-goals

- No live in-place restore while the server is running.
- No automatic key recovery, key rotation or bypass for legacy backups without a matching fingerprint.
- No silent deletion of unrelated configuration.
- No production rollout or migration as part of this engineering change.

## 3. Required transaction model

Use an explicit, versioned, durable journal stored in a private transaction directory under `dataDir`, with restrictive permissions. The journal must contain only operational metadata: transaction ID, schema/version, phase, relative managed paths, expected component hashes/inventories, and recovery intent. It must never contain backup passphrases, master keys, tokens, document plaintext or other secrets.

Because `dataDir` and `configDir` may be on different filesystems, do not claim a single atomic rename can commit the whole society. Instead use a recoverable multi-component protocol:

- Stage every candidate component on the same filesystem as its final destination.
- Preserve each prior component on its own filesystem before replacing it.
- Record each completed operation durably before proceeding.
- Keep both old and candidate copies until all components are installed and post-install verification succeeds.
- Commit only after complete verification. Cleanup is a later, separately journalled phase.
- If any operation fails before commit, restore the prior generation component-by-component using the same journalled, idempotent protocol.
- If the process stops during rollback, startup continues rollback from the last durable journal state.
- If the process stops after commit but before cleanup, startup verifies the committed generation and resumes cleanup; it must not roll back a committed restore merely because temporary files remain.

Use atomic temp-file-write + fsync + rename for each journal update, and fsync the containing directory where supported. Document platform/filesystem assumptions and fail closed if required durability primitives are unavailable. Do not overstate power-loss guarantees on filesystems that do not provide them.

## 4. Proposed state machine

```text
IDLE
  |
  v
PREPARED          archive + key + staged DB/vault/config validated
  |
  v
PRESERVED         old managed components snapshotted and verified
  |
  v
INSTALLING        each component install is journalled and checksummed
  |
  v
VERIFYING         DB integrity/schema/audit/society/vault/config checks
  |                         |
  | all pass                | any failure
  v                         v
COMMITTED                 ROLLING_BACK
  |                         |
  v                         v
CLEANING                  ROLLED_BACK
  |                         |
  v                         v
IDLE                      IDLE (old generation restored)
```

Journal transitions must be monotonic and validated against an allow-list. Unknown versions, impossible transitions, missing required snapshots, checksum mismatches or ambiguous component ownership must block startup and require operator intervention. Never guess whether old or new data is authoritative.

## 5. Component handling

### Database and SQLite sidecars

- Require exclusive process ownership and a stopped server; a PID lock check alone is not a sufficient inter-process exclusion mechanism.
- Before snapshot/cutover, ensure SQLite has no active writer and checkpoint/close the live DB safely.
- Treat `hsms.db`, `hsms.db-wal` and `hsms.db-shm` as one coordinated component set. Do not delete a sidecar independently while an SQLite connection may still exist.
- Preserve exact prior bytes/state, including whether WAL/SHM existed.
- Install the candidate DB without opening it through the application until transaction recovery is complete.
- Verify SQLite integrity and schema compatibility before commit.

### Vault

- Stage and inventory all vault files; reject unsafe paths, symlinks and unexpected file types.
- Preserve the old vault tree before replacement.
- Verify file count, relative paths, sizes and hashes.
- Perform a bounded decryption smoke test using the configured master key; never log plaintext or key material.

### Configuration

- The current restore overlays archived config files and leaves unrelated files in place. Preserve this semantic explicitly.
- Snapshot only the exact configuration paths that the restore will overwrite, plus metadata needed to restore absent/existing state.
- Validate JSON and expected schema before installation.
- Ensure the configuration used by startup is not read until recovery has resolved the journal.
- Do not replace environment secrets or overwrite files outside the explicit archive allow-list.

## 6. Startup and restore exclusion

The server must locate the transaction journal using only stable environment-derived path configuration. Recovery must execute before `loadConfig()` reads mutable society configuration and before `createApp()` opens SQLite.

Use a single exclusive operating-system lock protocol shared by server startup and restore CLI. A stale PID file is not a lock: PID reuse and simultaneous check-then-act races must be addressed. Lock acquisition must be atomic and ownership-safe; release must not remove another process's lock.

Restore CLI must acquire the same exclusive lock before preflight/snapshot/cutover and hold it through commit or rollback. Server startup must acquire it before recovery and retain the appropriate server ownership lock after recovery.

## 7. Verification gates before COMMITTED

All checks below must pass against the installed candidate:

1. SQLite `PRAGMA integrity_check` returns `ok`.
2. Schema version is supported; no implicit destructive migration is run as part of restore verification.
3. Audit-chain verification passes and matches the backup manifest's audit head where applicable.
4. Society identity matches the backup manifest and expected restore target; require explicit operator confirmation if identity differs.
5. Vault inventory matches the staged manifest and all selected files pass decryption/authentication smoke tests.
6. Configuration JSON parses, required fields are present, and unrelated pre-existing files remain unchanged.
7. No SQLite WAL/SHM inconsistency remains; database can be reopened cleanly after validation.
8. A final transaction manifest records exact candidate component hashes and the committed transaction ID.

A failure in any gate triggers journalled rollback. If rollback verification fails, keep all generations and the journal, block startup, and provide a non-secret recovery report.

## 8. Fault-injection and restart test matrix

Inject both returned filesystem errors and abrupt process termination after every durable journal transition and after every component operation:

- after candidate staging;
- after each prior-component snapshot;
- before and after each database/WAL/SHM operation;
- before and after vault replacement;
- before and after every config file replacement;
- during candidate verification;
- immediately before and after COMMITTED;
- during rollback of each component;
- during cleanup of each retained generation.

For every interruption point, spawn a fresh process against the same temporary directory and verify deterministic recovery. Assertions must cover:

- complete old generation after rollback, or complete new generation after commit;
- no mixed DB/vault/config generation;
- exact DB records and audit chain;
- exact vault file inventory and bytes;
- exact overwritten config bytes and preservation of unrelated config files;
- correct restoration of originally absent paths;
- no loss of WAL/SHM state;
- repeat recovery is idempotent;
- secrets and document plaintext do not appear in journal or logs.

Also test data and config directories on separate mounts/filesystems where CI permits. If CI cannot provide that, test cross-device rename failures explicitly and ensure the protocol uses destination-local staging rather than assuming rename works across devices.

## 9. Implementation sequencing

1. Add pure journal schema/transition validation and unit tests.
2. Add durable journal IO helpers and crash/restart tests.
3. Add destination-local staging and verified snapshots.
4. Add exclusive server/restore lock.
5. Add pre-app startup recovery hook.
6. Implement install, verify, commit, rollback and cleanup phases.
7. Add exhaustive fault-injection matrix.
8. Run full test suite, demo build and generated-demo safety audit.
9. Obtain independent review of recovery state machine and filesystem durability assumptions.
10. Only then consider merging the security stack after F10 policy and other release blockers are resolved.

## 10. Acceptance criteria

This work is not complete because ordinary restore tests pass. It is complete only when:

- every injected crash point recovers to one internally consistent generation;
- every injected filesystem failure either rolls back and verifies the prior generation or blocks startup without deleting recovery material;
- repeated recovery is safe;
- no live data is destroyed before a verified recoverable snapshot exists;
- startup recovery runs before SQLite and mutable society config are opened;
- exact-head CI passes;
- an independent reviewer challenges the state machine, path handling, lock protocol and durability guarantees.

**Release status:** failure-atomic restore remains a critical release blocker until these criteria are demonstrated. This document itself is a design aid, not an implementation or operational restore certification.


## 11. Source-review findings to carry into implementation

A focused source review of the parent implementation confirms these additional constraints. These are code-level observations, not hypothetical design preferences:

1. **The restore CLI does not acquire a lock.** `scripts/restore.js` reads `config.lockPath`, parses a PID and refuses only if that PID appears alive. It then proceeds without creating or holding an exclusive lock. A server can start after this check and race the restore.
2. **The server lock acquisition is also check-then-write.** `src/server.js` reads the PID file, checks liveness, and then uses `writeFileSync` without exclusive creation or an OS-level lock. Two server processes can both pass the check and overwrite the same lock file. PID reuse and stale-file handling are additional concerns.
3. **The current startup order is earlier than the lock.** `src/server.js` calls `loadConfig()` before acquiring the lock. `loadConfig()` reads `society.json` and `rules.json`; recovery therefore cannot simply be inserted after the existing call and still meet the pre-configuration recovery requirement.
4. **Environment-derived paths need a small bootstrap layer.** The recovery/lock bootstrap must derive only the stable data/config directory paths from environment variables and defaults, without parsing mutable society JSON. It must validate canonical paths and ensure the journal and lock are bound to the intended society data directory before any mutation.
5. **The current safety backup is not rollback.** `restoreBackup()` creates a pre-restore backup by opening the live SQLite database and reading the live vault/config. It is a useful recovery artifact, but it does not automatically return the live installation to its previous generation after a partial cutover. The new transaction must preserve and verify rollback material before the first live mutation.
6. **Lock lifetime and ownership must be explicit.** The server must hold its exclusive ownership for the entire period in which it has an open database. The restore CLI must hold the same exclusion from before inspecting mutable live state until commit/rollback and cleanup reach a safe journalled point. Release must prove ownership (for example, by an OS lock handle or an unguessable owner token) and must not unlink a successor's lock.
7. **Avoid a self-deadlock during startup recovery.** If startup acquires the exclusive lock and then calls recovery, recovery must accept the already-held lock context rather than trying to acquire the same lock again. Conversely, no public helper should silently skip locking when called without a validated owner context.

Implementation must add regression tests that demonstrate: two simultaneous server starts cannot both acquire ownership; restore and server startup cannot overlap; a restore attempt cannot slip between stale-PID inspection and lock acquisition; and lock release by an old process cannot remove a newer owner's lock. These are mandatory acceptance tests, not optional hardening.



## 12. Candidate process-lock primitive for implementation review

A promising implementation candidate is a **dedicated SQLite lock database**, separate from the society's operational database, held open for the full lifetime of the server or restore process.

Why this candidate merits a prototype:

- This codebase already requires Node.js >=22.13 and uses the built-in `node:sqlite` `DatabaseSync` API; no native npm lock dependency is necessarily required.
- A dedicated lock DB can be located under the stable, environment-derived `dataDir`, before mutable society configuration is loaded.
- In SQLite's normal rollback-journal locking mode, `BEGIN EXCLUSIVE` obtains an exclusive database lock. The owning process retains it by keeping the connection and transaction open.
- The lock DB should be a permanent coordination file. Do not unlink it on release: release by rolling back/closing the owning connection, leaving a stable inode/path for other processes.
- If a process exits or is killed, the operating system releases its SQLite file locks; the next process can attempt acquisition without guessing whether a PID is stale or risking removal of a successor's lock file.

### Prototype evidence (not repository CI)

A local Node.js 22.16.0 prototype using `node:sqlite` was exercised:

1. Process/connection A opened a dedicated lock DB and executed `BEGIN EXCLUSIVE`.
2. A second connection to the same file could not begin an exclusive transaction and received `database is locked`.
3. After A rolled back and closed, a third connection acquired the exclusive transaction.
4. In a separate-process test, a child acquired the exclusive transaction; after the child was killed, a new process acquired it successfully.

This is useful feasibility evidence only. It is not a test of the repository implementation, production filesystem, multi-host behaviour, or the final lock lifecycle.

### Required implementation shape

- Add a small bootstrap path resolver that derives the canonical `dataDir` from environment variables/defaults only. It must not read `society.json`, `rules.json`, or other mutable configuration.
- Create/open a dedicated lock DB under that directory with restrictive permissions. Keep it in rollback-journal mode; do not enable WAL for the lock DB unless a reviewer demonstrates why that is safe and necessary.
- Set a bounded/zero busy timeout appropriate to the chosen UX. On contention, fail startup/restore with a clear "another process owns this society" error; never fall back to PID checks.
- Acquire `BEGIN EXCLUSIVE` before `loadConfig()` in server startup and before `loadConfig()`/live-state inspection in the restore CLI. Keep the same connection open through server lifetime or through restore commit/rollback and cleanup to a safe journalled point.
- On clean release, roll back the lock transaction and close the connection. Do not delete the lock DB or its journal file manually; let SQLite manage its own files.
- Ensure every failure path closes/releases only the handle it acquired. Startup recovery should accept an already-held lock handle and must not acquire a second lock recursively.
- Consider a narrow lock-owner wrapper with explicit acquire/release state; avoid an exported "skip lock" boolean or a public restore path that silently bypasses ownership.
- The lock DB path must be canonicalized and checked against the society's intended data directory. Symlink/path substitution and directory-permission assumptions need tests and review.

### Mandatory validation before accepting this approach

1. Two separate server processes started concurrently: exactly one acquires ownership.
2. Restore and server startup raced repeatedly: they never overlap their critical sections.
3. A process killed while holding the lock: the next process can acquire it without deleting/recreating the lock DB.
4. A failed startup after acquisition releases its own lock.
5. A prior owner cannot release a later owner's lock (the lock DB is not unlinked or replaced).
6. Lock contention has bounded behaviour and a clear operator-facing error.
7. Test the actual deployment filesystem and document limitations. SQLite file locks must not be assumed reliable on arbitrary network filesystems or across hosts; if the deployment topology requires multi-host shared storage, use a proven distributed/OS locking primitive appropriate to that topology instead.
8. Verify lock acquisition occurs before mutable configuration reads, SQLite application startup, scheduler startup, and any restore snapshot/cutover work.

**Decision status:** candidate for implementation and independent review, not yet selected as the final production locking design. The prototype above must not be represented as repository test coverage or production certification.
