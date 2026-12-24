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
