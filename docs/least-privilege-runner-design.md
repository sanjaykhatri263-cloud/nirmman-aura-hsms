# Least-Privilege Engineering Runner — Design and Threat Model

**Status:** Design only; not activated  
**Baseline:** `main` at `960733502bcb792a8e70bb7719ba025689430543`  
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
- Repository metadata confirms the default branch is `main`. The GitHub integration could not read branch-protection settings (403); protection state is therefore **unknown**, not assumed disabled or enabled.
- The repository metadata endpoint does not expose the effective default GITHUB_TOKEN permission setting. The current effective permissions are **unknown**.

## 3. Staged architecture

### Stage A — read-only queue reporter

Trigger: manual `workflow_dispatch` only.

Allowed behaviour:
- Check out the requested default-branch revision.
- Validate required queue sections, unique task IDs, known status vocabulary, exact SHA formatting where a SHA is recorded, and presence of explicit founder-gate language for gated work.
- Produce a Markdown run summary containing the checked-out SHA, validation result, task counts by status, and any validation errors.
- Retain the normal GitHub Actions run log and job summary as the evidence record.

Required constraints:
- Explicit workflow/job `permissions: contents: read` only.
- No repository, environment, organization, or provider secrets.
- No model API calls, network fetches beyond normal source checkout, external notifications, PR comments, issue edits, branch writes, deployments, or artifact publishing in the first slice.
- No schedule or push trigger; manual dispatch only.
- No user-supplied arbitrary shell commands, branch names, URLs, or task instructions interpolated into shell.
- No write token or PAT. Do not use `pull_request_target`.
- Use a minimal Node script with built-in modules; no new runtime dependency.
- Pin third-party Actions to reviewed full commit SHAs before activation, or document why a first-party action cannot be pinned. Do not assume a mutable major-version tag is immutable.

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

## 6. Approval and activation gates

Before Stage A workflow code is committed or enabled:
1. Independently review the proposed workflow, action pin SHAs, parser and test fixtures.
2. Confirm the effective repository Actions token defaults and branch rules using an authorised GitHub settings view; current connector access did not establish these facts.
3. Obtain explicit founder approval for introducing the workflow and its explicit token-permission declaration, because this is an automation/security-permission change.
4. Confirm no new credentials, paid services, provider access, or recurring schedules are introduced.

Before any later stage, create a separate decision record and threat model for its exact permissions, data flows, cost and rollback.

## 7. Current outcome

This document records a design and threat model only. No workflow, script, secret, permission, repository setting, branch rule, provider connection, background runner, or deployment was changed or activated.
