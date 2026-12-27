# Independent Security Review — Stage A Queue Reporter

**Date:** 27 December 2026  
**Reviewed baseline:** `f4ec399e893f67ba9369c3d4bfbae33ceb0892b9`  
**Review mode:** Read-only; no repository or account settings changed  
**Verdict:** **APPROVE WITH CONDITIONS**  
**Authority:** Written technical assessment only; not a formal GitHub APPROVE and not founder authorization.

## Executive conclusion

The Stage A read-only queue reporter is sound in principle, provided its implementation is hardened as described below. It is not ready to activate. The reviewer found that the reviewed baseline had no classic branch protection (HTTP 404), no repository rulesets, and only one listed collaborator. This means formal independent review and merge gates were not technically enforceable through the observed repository configuration at that baseline.

These settings were reported by the independent reviewer using a local `gh api` session. The current ChatGPT GitHub connection cannot independently re-read all administration endpoints; its later branch-protection request returned 403. Treat the findings as evidence for the reviewed baseline, not as a fresh assertion about every current setting.

## Findings

### High

1. **Governance enforcement gap.** At the reviewed baseline, classic branch protection returned 404, rulesets were empty, and the collaborator list contained only the repository owner. Stage D formal independent approval cannot be satisfied with the observed collaborator setup. Before relying on technical enforcement, review and configure appropriate branch rules and arrange a genuinely independent reviewer identity. These are security/access changes and require explicit founder approval.
2. **Manual dispatch ref and checkout credential controls.** A `workflow_dispatch` workflow must explicitly reject refs other than `refs/heads/main`, check out `${{ github.sha }}` rather than a free-text input, set `persist-credentials: false`, and accept no arbitrary branch, URL, command or task inputs.

### Medium

3. **Action supply-chain controls.** Pin all actions used by Stage A to reviewed full 40-character commit SHAs. Existing workflows also use mutable major tags; hardening those workflows is a separate task. The reviewed baseline reported Actions policy as allowing all actions and not requiring SHA pinning.
4. **Existing workflow permission boundaries.** Add explicit least-privilege permissions to CI. In the Pages workflow, move `pages: write` and `id-token: write` to the deploy job only, and run the public-output audit before publishing the artifact. Keep these changes separate from Stage A.
5. **Queue parsing and summary injection.** Do not validate free-form Markdown with fuzzy regexes as the authoritative ledger. Prefer a strict machine-readable JSON ledger with schema, unique IDs, closed status vocabulary, SHA format, required gate fields and cross-field consistency validation. Sanitize any dynamic output written to `$GITHUB_STEP_SUMMARY`; report structured counts/IDs/SHAs rather than raw queue prose.
6. **GitHub Pages source ambiguity.** The reviewer observed Pages API `build_type: legacy` and source `main:/` while an Actions deployment workflow also existed. Verify the Pages source in repository settings and inspect served paths before claiming only the generated demo is exposed.

### Low

7. **Design and runner hardening details.** Reconcile stale baseline metadata and document `timeout-minutes`, a concurrency group, `persist-credentials: false`, direct `node` execution rather than npm lifecycle scripts, and the fact that external ChatGPT GitHub/Render connectors are separately governed capabilities.
8. **Secret/data tracking check.** Broaden the CI tracked-file check to cover `.env.*`, private-key extensions, nested data directories and SQLite database files. Existing secret scanning and push protection are useful backstops, not replacements for a complete check.

## Minimum safe Stage A shape

- Manual `workflow_dispatch` only; no inputs, schedule, push, PR or `pull_request_target` trigger.
- Workflow-level `permissions: {}`; one job with `contents: read` only.
- Job condition requires `github.ref == 'refs/heads/main'` and the repository default branch to be `main`.
- Checkout exact `${{ github.sha }}`; `persist-credentials: false`.
- Reviewed full-SHA pins for checkout/setup-node.
- `timeout-minutes: 5` and a single concurrency group.
- Pure Node built-ins only; run `node scripts/validate-queue.js` directly, no npm install, shell interpolation, child processes, dynamic code execution or network calls.
- Strict JSON schema and adversarial fixtures, including malformed data and Markdown/HTML/control-character injection.
- No secrets, provider calls, write endpoints, PR comments, branch writes, deployments, external notifications or artifacts.

## Explicit non-authorizations

This review does not authorize adding or changing branch protection, rulesets, collaborators, Actions settings, secrets, environments, workflows, credentials, providers, schedules, paid services or deployments. It does not authorize Stage A activation. Each security/access or automation-permission change remains subject to explicit founder approval and independent review.

## Verification limits

The reviewer could not verify environment secrets, account-level secrets, billing/spend caps, runner configuration, Render settings, external connector permissions, actual browser-served Pages paths, or the existence of an independent reviewer account outside the observed collaborator list.

## Required disposition

1. Preserve this report as conditional independent technical review.
2. Reconcile the Stage A design document and queue with the findings.
3. Keep Stage A unimplemented and inactive pending a separate founder decision and any required security/access configuration.
4. Address existing CI/Pages workflow hygiene in separate, independently reviewed work.
