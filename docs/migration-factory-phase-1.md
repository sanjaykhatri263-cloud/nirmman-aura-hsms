# Migration Factory — Phase 1

## First supported migration path

Phase 1 deliberately starts with a controlled flat-register CSV preflight. It is the foundation for the wider society migration factory, not a generic database loader.

Template headings:

`wing,number,floor,carpet_sqft,occupancy`

- `wing` and `number` are required.
- `floor` is optional; accepted range is -2 to 200.
- `carpet_sqft` is optional at preflight but a blank value is visibly warned because billing requires a verified area.
- `occupancy` is optional and defaults to `OWNER_OCCUPIED`; allowed values are `OWNER_OCCUPIED`, `RENTED`, `VACANT`.

## Safety contract

- UTF-8 CSV only in this phase; 2 MB and 5,000-row limits.
- Duplicate headings, malformed quoting, inconsistent row widths and unknown columns are surfaced.
- Existing unit keys and duplicates inside the file are blocking conflicts. No overwrite or silent deduplication.
- The preflight returns a deterministic SHA-256 fingerprint and row-level findings.
- The core is pure and non-mutating. It does not open the database, create flats, create users, import balances or infer ownership.
- A blank carpet area is a warning, not a fabricated zero-area assertion. The internal preview representation uses zero only because the current schema requires a numeric field; an eventual apply step must require the area to be explicitly supplied and independently checked before creating billable flats.

## Next release gates

1. Add a downloadable template and authenticated preview screen.
2. Persist a PREVIEWED batch manifest and staged payload in `migration_batches`.
3. Add a distinct maker/checker apply step with a fresh conflict check.
4. Add source-to-target flat-count reconciliation, rollback/reversal evidence and export.
5. Add vendor and member workflows only after flat staging tests pass. Member identity and financial balances remain separate controlled workflows.

No live customer data is used by this phase.
