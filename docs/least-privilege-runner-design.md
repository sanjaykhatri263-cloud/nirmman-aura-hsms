# Least-Privilege Engineering Runner — Design and Threat Model

**Status:** Design only; not activated  
**Original design baseline:** `960733502bcb792a8e70bb7719ba025689430543`  
**Independent review baseline:** `f4ec399e893f67ba9369c3d4bfbae33ceb0892b9`  
**Latest repository HEAD reconciled:** `4f198b8c9ebf325296e7cbe90ec46f5d8709a310` (27 Dec 2026)  
**Scope:** First autonomous engineering orchestration slice (CB-005)

## 1. Decision

Build this in independently reviewable stages. The first implementation should be a manually dispatched, report-only GitHub Actions workflow that validates the delivery ledger and emits a concise run summary. It must not call an AI provider, write repository content, create branches or pull requests, alter settings, deploy, or contact residents.

Do not activate any stage that expands permissions, introduces secrets, connects an external model, or incurs spend until the relevant founder approval and independent security review are recorded.

## 2. Repository findings at the baseline

- The repository is public and its default branch is `main`.
- Existing workflows are `.github/workflows/ci.yml` and `.github/workflows/demo-pages.yml`.
- The CI workflow runs the Node test suite, builds the sample-data demo, and audits generated public output. It does not declare a workflow-level or job-level `permissions` block.
- The Pages workflow declares `contents: read`, `pages: write`, and `id-token: write`; it deploys the sample-data demo.
- `package.json` uses Node.js 22 and has a test command, but no queue-validation or engineering-report command.
- The repository tree contains no existing dedicated engineering runner.
- Independent read-only review of baseline `f4ec399e893f67ba9369c3d4bfbae33ceb0892b9` reported classic branch protection HTTP 404, no repository rulesets, and only the owner account in the collaborator list. It also reported Actions enabled, allowed actions set to all, SHA pinning not required, default workflow token permissions set to read, and GITHUB_TOKEN approval of PR reviews disabled. These are observations at that reviewed baseline, not a fresh assertion about all current settings.
- The current ChatGPT GitHub connection cannot re-read all administration endpoints: its branch-protection request returned 403. Current protection/settings must be verified in an authorized repository administration session before activation or any governance claim.

## 3. Staged architecture

### Stage A — read-only queue reporter

Trigger: manual `workflow_dispatch` only.

Allowed behaviour:
- Run only when the dispatch ref is exactly `refs/heads/main` and the repository default branch is `main`.
- Check out the exact triggering SHA (`github.sha`), never a user-supplied ref or branch input.
- Validate a strict machine-readable JSON ledger: schema, unique task IDs, closed status vocabulary, exact 40-character SHA formatting, required founder-gate fields, and cross-field consistency. Do not treat regex matches in free-form Markdown as authoritative.
- Produce a Markdown run summary containing the checked-out SHA, validation result and structured counts/IDs/SHAs. Sanitize dynamic content; do not copy raw queue prose or untrusted Markdown/HTML into the summary.
- Retain the normal GitHub Actions run log and job summary as the evidence record.

Required constraints:
- Workflow-level `permissions: {}`; the single reporting job receives `contents: read` only.
- `workflow_dispatch` has no free-text inputs. Gate the job with `github.ref == 'refs/heads/main' && github.event.repository.default_branch == 'main'`.
- Checkout uses `ref: ${{ github.sha }}` and `persist-credentials: false`.
- Pin every action used by Stage A to a reviewed full 40-character commit SHA.
- Set `timeout-minutes: 5` and a single concurrency group with `cancel-in-progress: false`.
- No repository, environment, organization, or provider secrets.
- No model API calls, network fetches beyond normal source checkout, external notifications, PR comments, issue edits, branch writes, deployments, or artifact publishing in the first slice.
- No schedule or push trigger; manual dispatch only.
- No user-supplied arbitrary shell commands, branch names, URLs, or task instructions interpolated into shell.
- No write token or PAT. Do not use `pull_request_target`.
- Use a minimal Node script with built-in modules; no new runtime dependency. Invoke it directly with `node scripts/validate-queue.js`, not through npm lifecycle scripts. No child processes, eval/new Function, dynamic imports, shell interpolation or network calls.

Acceptance:
1. Workflow can be manually dispatched against the default branch.
2. The workflow token is limited to `contents: read`.
3. A valid queue produces a successful, SHA-labelled summary.
4. Deliberately malformed fixtures fail validation with actionable messages.
5. Workflow does not modify the working tree or call any write endpoint.
6. Workflow run evidence is linked from the queue only after the run is actually verified.

### Stage B — external model dispatch (not authorised)

Would require an approved provider, explicit secret creation, data-transfer review, prompt-injection controls, cost/usage limits, retention review, and independent security assessment. Never send private source, secrets, member records, bank data, documents, or production data to a model provider by default. No provider is selected or authorised by this design.

### Stage C — branch and PR creation (not authorised)

Would require a separately scoped GitHub App or fine-grained token, repository-specific permissions, protected-branch/ruleset review, task allowlists, diff-size limits, and a sandboxed implementation environment. The reporter must not be upgraded into a general-purpose write bot.

### Stage D — independent review (human/account boundary)

A builder identity cannot provide its own independent formal approval. Require a different qualified GitHub identity to submit a formal APPROVE on the exact current head. A generated review report is not a GitHub approval.

### Stage E — merge and release (not authorised)

Merging, deployment, production configuration, real-data intake, payments, and external communications remain separate gates. A green workflow does not waive the existing delivery governance policy.

## 4. Threat model and controls

| Threat | First-slice control |
|---|---|
| Malicious task text / prompt injection in queue | Treat queue values as untrusted data; parse a fixed schema; never execute task text |
| Token compromise or overreach | Explicit read-only token; no PAT or secrets; no write endpoints |
| Supply-chain compromise in Actions | Pin actions to reviewed full commit SHAs; minimise actions and permissions |
| Untrusted pull-request code | Manual dispatch on default branch only; do not run on PR code or use `pull_request_target` |
| Secret or personal-data exfiltration | No secrets, model provider, external HTTP calls, or real data in Stage A |
| Accidental production change | No deploy permissions, environment, Render credential, or production trigger |
| Cost runaway | No paid provider, scheduled trigger, or recurring workload |
| False completion claims | SHA-labelled summary; only report checks actually run; queue records evidence links and status |
| Concurrent queue mutation | Read-only Stage A; later write stages must use optimistic concurrency and single-writer coordination |
| Forged approval | Require formal independent GitHub review from a different identity on exact head |

## 5. Explicit non-goals for Stage A

- No autonomous coding or model orchestration.
- No continuous/background execution between sessions.
- No automatic issue triage or PR creation.
- No automatic merge, rebase, cherry-pick, deployment, or rollback.
- No changes to branch protection, repository settings, Actions settings, secrets, environments, billing, or collaborators.
- No access to society/member/bank/document data.

## 6. Independent review disposition and activation gates

The independent security review dated 27 December 2026 returned **APPROVE WITH CONDITIONS**. Its complete findings are recorded in `docs/stage-a-independent-security-review-2026-12-27.md`. This is a written technical assessment, not a formal GitHub APPROVE and not founder authorization.

Before Stage A workflow code is committed or enabled:
1. Independently review the proposed workflow, action pin SHAs, parser and test fixtures.
2. Confirm current effective repository Actions token defaults, branch rules/rulesets, collaborator/reviewer availability, Actions policy and Pages source using an authorized GitHub settings view. The reviewer observed no protection/rulesets and one collaborator at the reviewed baseline; current administration state remains unverified by this connection.
3. Obtain explicit founder approval for introducing the workflow and its explicit token-permission declaration, because this is an automation/security-permission change.
4. Confirm no new credentials, paid services, provider access, or recurring schedules are introduced.

Before any later stage, create a separate decision record and threat model for its exact permissions, data flows, cost and rollback.

## 7. Separate existing-workflow hygiene findings

The independent review identified follow-up items outside Stage A: explicit least-privilege permissions and checkout credential handling in `.github/workflows/ci.yml`; moving Pages write permissions to the deploy job in `.github/workflows/demo-pages.yml`; running the public-output audit before Pages artifact upload; pinning existing Actions; broadening tracked secret/data file checks; and resolving the Pages API legacy-source ambiguity. These must be separate, narrowly scoped changes with their own review and approval. They are not bundled into Stage A.

## 8. Current outcome

This document records a design, threat model and conditional independent review only. No workflow, script, secret, permission, repository setting, branch rule, collaborator, provider connection, background runner, schedule or deployment was changed or activated.
