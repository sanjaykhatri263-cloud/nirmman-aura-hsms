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
