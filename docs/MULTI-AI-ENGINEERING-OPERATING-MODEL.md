# ClearBlock Multi-AI Engineering Operating Model

**Status:** Mandatory engineering policy and collaboration playbook  
**Date:** 24 December 2026  
**Applies to:** `sanjaykhatri263-cloud/nirmman-aura-hsms`  
**North star:** ClearBlock A-to-Z — Your AI Society Operations Partner

This playbook activates the owner's ChatGPT + Gemini + GitHub + CI + Render operating model. It accelerates the existing roadmap; it does not replace the product plan or the 20-iteration quality programme.

## Mandatory product interface contracts: stakeholder outputs and imports

Before feature-scale implementation of any domain that creates reports, exports, uploads or migration paths, the task must reference `docs/clearblock-stakeholder-output-and-import-standard.md` and specify:
- Which stakeholder receives each output, its report code, format (PDF/XLSX/CSV/dashboard), permission boundary, approval/signature state and source-of-truth data.
- Which import template/version is accepted, required columns/IDs, validation, staging/preview, duplicate/idempotency, approval, reconciliation and error handling.
- For bank imports, whether the path is bank-native CSV mapping, canonical CSV, PDF/OCR or API; never claim unsupported formats. Statement ingestion must remain distinct from receipt/voucher/journal posting.
- Which statutory form/version and legal applicability is being targeted, with current CA/legal validation evidence before any output is labelled filing-ready.
- Exact tests for privacy filtering, output integrity, import errors, duplicates, partial failures, reconciliation and audit trail.

No agent may invent an export layout, migration schema or import-to-ledger side effect independently of these standards. Proposed deviations must be recorded in the implementation plan and approved before code generation. This standard does not authorise live data migration, financial policy changes, statutory certification or production filing.

## 1. Roles and authority

| Participant | Responsibility | Boundary |
|---|---|---|
| ChatGPT | Command Centre: product direction, architecture, task specs, integration, review, QA, continuity and reporting | Does not claim to have run Gemini or local commands unless actually done |
| Gemini | Independent engineering partner: repository analysis, challenge, bounded coding, debugging, tests, security and UX review | Works only with the access and entitlements actually available; generated changes require review |
| GitHub | Shared code/change source of truth | Use isolated branches and reviewable PRs; protect `main` |
| CI | Repeatable verification | Report exact tests/checks and failures; never infer broader certification |
| Render | Demo delivery and deployment evidence | Verify exact commit and live state; no unapproved paid resource changes |
| Human owner | Final authority | Approves production releases, paid commitments, real-data operations, payments and external communications |

## 2. Standard cycle

1. **Think:** ChatGPT states user problem, value, constraints, acceptance criteria and proposed architecture.
2. **Challenge:** Gemini independently critiques assumptions, complexity, security, performance, usability and cost; it should propose alternatives and explain failure modes.
3. **Plan:** ChatGPT adjudicates the challenge and assigns isolated tasks and file ownership.
4. **Build:** Each agent works on a dedicated branch or isolated working copy. Avoid concurrent edits to the same critical files.
5. **Cross-review:** The other agent reviews the diff, tests and architectural impact.
6. **Verify:** Run focused tests, full test suite, build, generated-demo audit and practical user journeys as appropriate.
7. **Deliver:** Open PR, report actual CI evidence, merge only after gates pass, then verify deployment separately.
8. **Learn:** Record limitations, deferred work and the next highest-value task.

## 2A. Mandatory architecture-first and integration-led product policy

This section is mandatory policy for all ClearBlock product work. It governs ChatGPT, Gemini, human contributors, specialist coding agents and generated code. It takes precedence over any task-level instruction that would create an uncoordinated feature, duplicate a domain source of truth or bypass integration controls.

### Central Systems Architecture — design the whole product first

The Chief Systems Architect is accountable for the complete product architecture, not just the design of an individual feature. Before a cross-module capability is released for parallel implementation, the architecture must define:
- product context, user/actor journeys and bounded contexts;
- domain ownership, canonical entities/identifiers, data lifecycle and source of truth;
- module responsibilities and forbidden cross-module writes;
- API/command, event, asynchronous-job and read-projection contracts;
- permission/action requirements, society/flat scope, privacy and audit lineage;
- transaction boundaries, consistency, idempotency, retries and failure behaviour;
- non-functional standards: performance, accessibility, localisation, reliability, observability and recovery;
- dependencies, parallel-safe work packages, architecture decisions (ADRs), test strategy and staged integration plan.

Architecture is a living, versioned repository artefact. Changes to shared contracts, domain ownership or cross-cutting decisions require an ADR and review by the Systems Architect and Integration Lead before implementation is fanned out.

### Chief Integration Architect — one assembly authority

The Chief Integration Architect / Integration Lead owns the executable integration plan and is the single technical authority for accepting components into the integrated product. Responsibilities include contract registry, dependency graph, sequencing, shared-file/schema collision control, compatibility, adapters, cross-module tests, integration queue, defect return and exact-head evidence.

The owning domain remains authoritative for its records. Another module must use an explicit command/API or consume a published event; it must not directly write another domain's authoritative tables. Use versioned, correlated and idempotent domain events for committed facts, retryable jobs for slow work, derived projections for dashboards and provider adapters for external systems. A projection is never a second source of truth. Do not add microservices or a broker without a documented architecture decision and demonstrated need.

### Scalable code generation — no artificial task cap

Code-generation capacity is not the bottleneck and must not be artificially capped by a fixed number of implementation tasks. Once architecture and contracts are clear, the Orchestrator may create as many independent, well-specified coding packages as available tools/agents can safely execute.

Each package must identify capability and user outcome, bounded-context owner, architecture/ADR reference, contract IDs and versions, canonical data ownership, dependencies, permitted files, shared-file conflicts, risk/approval class, acceptance criteria, tests and integration instructions.

Parallelise independent backend, frontend, data, test, documentation and adapter work aggressively. Serialise changes to shared schemas, canonical contracts, auth policy, route registries and other high-collision files. Generated output is a candidate component—not integrated product code—until it satisfies the approved contract, passes compatibility and end-to-end tests, receives required reviews and has exact-head CI evidence.

**No artificial cap on code-generation tasks does not mean unrestricted repository writes, simultaneous conflicting edits, unlimited PRs, automatic merges, permission changes, production data access or release authority.** The maximum-two-open-PR rule and all founder approval gates remain unchanged.

### Mandatory integration and completion gates

A component can be accepted only when:
1. it matches the approved contract and owning-context invariants;
2. authentication, server-side authorization and object/society/flat scope are enforced;
3. duplicate, retry, concurrency, invalid input and partial-failure cases are safe;
4. audit lineage, privacy and migration/rollback expectations are met;
5. provider/consumer contract tests and relevant end-to-end regression tests pass;
6. independent exact-head review and exact-head CI are recorded where required;
7. its release state is accurately labelled (branch, PR, merged, demo, pilot or production).

Measure verified integrated user journeys, contract coverage, integration lead time/rework, regressions and exact-head assurance—not generated lines of code or agent count.

### Mandatory code decomposition and stitch plan

The Systems Architect and Integration Lead must produce and maintain a **code-level implementation and integration plan at the same time as the functionality/architecture map**. A feature list or conceptual diagram alone is not an implementation plan.

Before feature-scale code generation is assigned, the plan must show:
- existing source modules, route handlers, database tables/migrations, page components, tests and runtime composition points that own or participate in each capability;
- the exact new/changed code units expected (services, commands, queries, validators, repositories, migrations, UI components, jobs and adapters), with a clear authoritative owner;
- versioned producer/consumer contracts, input/output/error shapes, stable IDs, transaction boundaries, event envelope, idempotency, retry, concurrency and partial-failure behaviour;
- a dependency graph and build sequence that shows which components can be built independently and which must be integrated serially;
- permitted file lists and shared-file collision ownership, especially schema/migrations, auth policy, route composition, canonical contracts and shared UI helpers;
- the stitch sequence: persistence/repository → owning-domain commands → cross-domain contract → permission-filtered read model → UI → contract/E2E tests → integration/release evidence;
- consumer/provider compatibility, migration/rollback, observability, audit, security, privacy, accessibility and operational acceptance for each vertical slice;
- explicit code packages for parallel agents, each with owner, branch/workspace boundary, dependencies, acceptance criteria and exact integration destination.

Every coding package must link both the functionality-map capability and its implementation-plan section. Generated code must not invent module boundaries or call another domain's tables directly. If source inspection changes the design, update the contract and dependency graph before further fan-out.

The integration plan is a living executable work map. Update it as code lands: exact branch/PR/SHA, changed files, tests, contract compatibility, unresolved gaps and release state. Never label a planned interface as implemented merely because its diagram or task package exists.

### Required architecture pack

The authoritative working pack is:
- [Central Architecture & Integration Blueprint](central-architecture-and-integration-blueprint.md)
- [ClearBlock Code Decomposition & Integration Master Plan](clearblock-code-and-integration-master-plan.md)
- [Core capability register](core-capability-register.md)
- [Engineering operating model](engineering-operating-model.md)
- [Engineering task contract](templates/engineering-task-contract.md)

These documents must be reconciled with the actual current code before contracts are declared implemented. Documentation is not proof of runtime capability.

## 3. Repository and security protocol

- Repository: https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms
- Default branch: `main`.
- Current application is a Node.js ESM project; `package.json` requires Node.js >=22.13 and uses `npm test`.
- Never place secrets, `.env`, real society records, bank data, resident contact data or private documents in Gemini prompts or public branches.
- Prefer a temporary clone or scoped branch; use a least-privilege GitHub connection if direct access is needed.
- Do not give Gemini production environment access, Render admin access or broad account permissions.
- Keep AI tools away from arbitrary production SQL, shell, secret stores and unrestricted network access.
- A model may propose code; only deterministic application services, server permissions and human approvals authorise consequential actions.

## 4. Jio-provided Google AI Pro entitlement — current public facts

Jio's current FAQ says the Google Gemini offer is no longer available for new claims. Customers who already claimed it can continue the full 18-month subscription at no extra cost, subject to continuously maintaining the qualifying active Jio plan. Jio's FAQ lists higher daily limits for Gemini CLI and Gemini Code Assist among the benefits. See:
- Jio FAQ: https://www.jio.com/help/faq/mobile/offers/google-gemini-offer/
- Jio offer terms: https://www.jio.com/en-in/jio-google-gemini-terms-and-conditions/
- Gemini CLI quotas: https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/quota-and-pricing.md

The account-specific subscription, expiry date, qualifying plan and exact entitlements cannot be inspected by this project. The owner must confirm that the Google account used for coding shows an active Google AI Pro membership in Google One / Gemini settings. Google Gemini CLI's current quota page lists 1,500 requests per user per day for Google AI Pro sign-in; quotas and product entitlements can change. Do not assume API access is included. Do not assume Antigravity is included through the Jio offer: verify it in the signed-in account before relying on it.

### Safe setup checklist

- [ ] Confirm active Google AI Pro subscription and expiry in the Google account linked through MyJio.
- [ ] Confirm the Jio plan condition remains satisfied.
- [ ] Install Gemini CLI from Google's official documentation on a trusted development computer.
- [ ] Sign in using the same Google account that holds the active subscription.
- [ ] Check the CLI's displayed model/quota and run a harmless repository read-only task first.
- [ ] Confirm Gemini Code Assist/Antigravity access separately in their own interfaces.
- [ ] Do not create a Gemini API key or enable billing unless separately approved.
- [ ] Do not paste secrets or production data into prompts.

Official CLI documentation: https://github.com/google-gemini/gemini-cli

## 5. First three Gemini assignments

These are deliberately independent review tasks. Ask Gemini to return findings first; do not allow it to make broad code changes until ChatGPT has reviewed the recommendations and assigned a bounded implementation.

### Assignment 1 — Independent AI Companion architecture and implementation-gap review

**Goal:** Determine the shortest safe path from the existing Mentor/Guidance experience and AI trust architecture to a genuinely useful AI Society Operations Partner.

**Prompt to Gemini:**

> You are the independent principal engineer reviewing ClearBlock A-to-Z, an AI-first housing-society operations platform. Repository: https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms. Read README.md, docs/CLEARBLOCK-MASTER-PROJECT-REFERENCE.md, docs/ai-companion-trust-architecture.md, docs/committee-mentor.md, docs/committee-companion.md, docs/clearblock-20-iteration-quality-programme.md, then inspect the actual source code. Do not assume documentation means a feature is implemented.
>
> Map what exists as implemented, partial, documentation-only, missing or unverified. Assess the architecture for a Marathi/English natural-language AI agent that understands role and task, retrieves permission-filtered evidence, explains, guides, prepares drafts and orchestrates narrowly authorised application tools. Preserve deterministic business rules, server-owned identity/tenant/role/flat scope, maker-checker and human approval. No arbitrary SQL, shell, unrestricted ORM, self-approval or autonomous high-impact actions.
>
> Identify the 10 most important gaps, the smallest safe vertical slice for a read-only evidence-grounded companion, required typed tools and tests, model/provider abstraction, cost controls, AI-off fallback, prompt-injection controls and evaluation plan. Challenge the current architecture: explain what could fail in real society operations and what a stronger team would simplify. Provide a dependency-aware 2-week implementation sequence and acceptance criteria. Do not edit files or open PRs. Cite exact paths, functions and line numbers.

### Assignment 2 — Independent security, data-integrity and permission-boundary review

**Goal:** Find real exploitable weaknesses before increasing agent capability or onboarding real societies.

**Prompt to Gemini:**

> Independently audit the ClearBlock repository at https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms. Focus on authentication/session lifecycle, role and tenant/flat isolation, server-side authorization, CSRF/origin checks, file upload/download, export paths, migration import/apply, accounting maker-checker, audit log integrity, notification routing and AI tool boundaries. Inspect code and tests, not just documentation.
>
> Produce a severity-ranked findings report. For each finding give exact file/line, realistic attack or failure scenario, affected role/data, preconditions, impact, exploitability, recommended fix and regression test. Distinguish confirmed vulnerability from design concern or missing evidence. Look specifically for cross-flat/tenant IDOR, stale session authority, approval identity substitution, duplicate/replay, transaction race, unsafe file path, CSV formula injection, secret leakage and prompt injection through uploaded/vendor/member content.
>
> Do not change code, access live data, run destructive tests or attempt exploitation against any deployed service. Work from a local repository copy and static/test analysis only. Do not claim penetration testing or certification.

### Assignment 3 — First-time-user UX, Marathi accessibility and real-workflow friction review

**Goal:** Make the application dramatically easier for a new committee member, resident and guard, especially on a mobile phone.

**Prompt to Gemini:**

> Review the actual ClearBlock A-to-Z UI and source at https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms. Read the master reference and 20-iteration quality programme. Evaluate role-based navigation, first-run onboarding, daily command centre, Mentor/Guided/Independent modes, Gate, resident requests, finance, procurement and migration flows.
>
> Think like a first-time Marathi-speaking committee member with no ERP experience, a resident using a low-cost Android phone and a security guard using one hand under time pressure. Identify confusing labels, unnecessary steps, hidden next actions, poor error recovery, inaccessible contrast/tap targets, translation gaps, inconsistent patterns and places where AI assistance would remove real friction.
>
> Return a prioritised usability audit with exact routes/files, task walkthroughs, proposed before/after flows, low-cost improvements and measurable acceptance tests. Distinguish observed UI facts from inferred usability risks. Do not edit code. Do not recommend decorative redesign that weakens scanability or trust.

## 6. ChatGPT review and merge policy

Gemini reports are inputs, not instructions. ChatGPT must:
- verify each finding against current source;
- reject unsupported or speculative claims;
- compare proposed changes with existing architecture and roadmap;
- select bounded tasks and non-overlapping file ownership;
- create/review isolated PRs;
- run CI and regression tests;
- document accepted/rejected recommendations and why.

No direct push to `main` for substantial work. No deployment of a failing or unreviewed commit. No paid infrastructure or API usage without owner approval.

## 7. Initial repository/deployment baseline — 24 December 2026

- Repository is public; default branch is `main`.
- Main commit at the time of this audit: `0f92f539f58209b5e0b69bdf1f52465bd47c1d00`.
- The repository has a large set of historical feature/documentation branches; do not assume every branch is current or mergeable. Inspect each branch's divergence and associated PR before reuse.
- Open PR #13, "Platform foundation: Drive storage architecture and controlled migration roadmap", is stale relative to current main and reported non-mergeable. Review and reconcile it separately; do not merge blindly.
- Latest CI run `51491504701` failed: 264 of 265 tests passed. The failing test is `committee mentor starts enabled and tracks a 30-calendar-day onboarding window`. Root cause: `committeeMentorState(db, todayString)` uses the actual current India date when initialising the start date instead of the supplied `todayString`, making deterministic date tests fail as time advances. A targeted fix is proposed in the current branch; rerun full CI before merge.
- GitHub Pages workflows succeeded for the latest main commit, but that is not evidence that Render is serving the latest main commit.
- Render static demo service: `nirmman-aura-hsms-demo`, branch `main`, auto-deploy enabled, public URL https://nirmman-aura-hsms-demo.onrender.com. Last verified live deployment at this audit was commit `1e46a69e2178b284fb51b7e6a0d704dc2237d7d2`, older than the current main commit. Do not claim the latest commit is live until a new deployment is verified.
- Render service is a static fabricated-data demo, not a persistent live society production environment. No paid infrastructure was created during this audit.

## 8. Immediate next steps

1. Fix the date-default defect and get CI green.
2. Merge the reviewed documentation/playbook update only after required checks pass.
3. Ask the owner to confirm the active Google AI Pro entitlement and available coding device; then execute Gemini Assignment 1 first, followed by the independent security and UX reviews.
4. Use the results to define a thin vertical slice of the AI Society Operations Partner. Continue the existing product roadmap in parallel; do not let multi-AI setup become a project of its own.

---

**Operating mantra:** ChatGPT commands. Gemini challenges and accelerates. GitHub records and controls. Automated testing verifies. Render delivers. The human owner retains final authority.
