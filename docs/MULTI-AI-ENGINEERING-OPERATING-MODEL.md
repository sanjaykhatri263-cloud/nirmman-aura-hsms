# ClearBlock Multi-AI Engineering Operating Model

**Status:** Working collaboration playbook  
**Date:** 24 December 2026  
**Applies to:** `sanjaykhatri263-cloud/nirmman-aura-hsms`  
**North star:** ClearBlock A-to-Z — Your AI Society Operations Partner

This playbook activates the owner's ChatGPT + Gemini + GitHub + CI + Render operating model. It accelerates the existing roadmap; it does not replace the product plan or the 20-iteration quality programme.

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

## 7. Current repository and delivery baseline — 27 December 2026

- Repository: public GitHub repository; default branch is `main`.
- Current main at this snapshot: `f4b743347a7f7d6f50f44a4974d1f4004975378f`. This snapshot is a dated operational record, not a live status feed; refresh SHAs and checks before acting.
- Delivery governance is recorded in [`docs/delivery-governance-policy.md`](delivery-governance-policy.md): maximum two open PRs, exact-head CI, independent formal approval, and explicit founder gates for consequential changes. The 24-hour auto-merge rule excludes security/privacy, accounting, migrations, restore, real data, production deployment, payments, external notifications and paid infrastructure.
- **PR #193 — request-resolution permission:** open, non-draft; exact head `bdb23148caf27430efb6effc0b1319383d54c41f`; 8 commits ahead / 0 behind the recorded main; two feature files. Exact-head push and pull-request CI runs `52078988779` and `52078994186` succeeded. A read-only technical review reported no critical/high/medium code defects and 72 focused tests plus 24 permission-matrix probes passed. However, no formal independent GitHub APPROVE exists: the connected GitHub identity is the PR author. Keep open and unchanged until a different account submits a formal APPROVE on the exact current head and the founder explicitly approves merge. Do not deploy automatically.
- **PR #219 — synthetic bank-to-member statement pilot:** open, draft; exact reviewed head `018a93644f05e1640fb86725e5e81bf141feacc3`; 29 files and 1,462 changed lines in the reviewed snapshot, exceeding the 400-line review-size target. The independent review requested changes, identifying high-severity annual-close continuity and opening-balance/statement-export integrity defects, plus medium-severity bank matching, account parser and migration CSV concerns. Findings and decision gates are recorded in the PR description. Keep draft; do not merge as a monolith. All 67 live acceptance checks remain NOT RUN.
- **PR #208 — seed roster privacy correction:** closed/parked, unmerged; reviewed head `b80a586fd048d4997d6c17cec68175ff795f4e3a`. The read-only review reported the privacy scan and focused tests clean with conditions. Preserve the branch; only create a narrow replacement PR when a slot is free, after fresh current-main reconciliation, scan, CI and independent review.
- The two open PR slots are occupied by #193 and #219. Do not create a third open PR. Do not close or merge either simply to free a slot; use the documented parking/revisit process and preserve branches.
- Render static demo service `nirmman-aura-hsms-demo` was deployed from main commit `f4b743347a7f7d6f50f44a4974d1f4004975378f` on 27 December 2026. Deployment `dep-dcocfdd9fdbs738ar940` reported live and its build/public-output audit passed. This is a fabricated-data static demo, not a persistent live-society production environment. An independent browser/HTTP verification was not completed. The deployment does not include PR #193 or #219 and does not authorize production deployment or real data.

## 8. Immediate next steps

1. Obtain a formal GitHub APPROVE for PR #193 from an account other than its author, on the exact current head. Recheck head, base and CI after the review; then request explicit founder merge approval. Do not merge or deploy before both gates.
2. Resolve the five founder policy questions recorded in PR #219 before implementing the affected financial visibility, opening-balance presentation, bank mismatch/correction or close-export permission behaviour. Obtain CA/advocate input where the decision has statutory or legal implications.
3. Keep #219 draft and split its work into narrow, independently testable PRs only after a slot is available. Do not treat CI success as completion of the 67 live acceptance checks.
4. Preserve #208 parked. When a slot is free, create a clean narrow replacement against current main, rerun the privacy scan and CI, and obtain fresh independent formal approval.
5. Continue only routine, reversible, non-sensitive work autonomously. Stop for founder approval at the documented security/privacy, financial/accounting, migration/restore, real-data, production, payment, external-notification, paid-infrastructure and credential gates.

---

**Operating mantra:** ChatGPT commands. Gemini challenges and accelerates. GitHub records and controls. Automated testing verifies. Render delivers. The human owner retains final authority.
