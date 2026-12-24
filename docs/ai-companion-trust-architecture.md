# ClearBlock AI Companion — Trust, Tool and Operating Architecture

> **Implementation status (24 December 2026): Design-only / no AI runtime.** This repository currently contains **no** LLM SDK, natural-language agent, model gateway, or tool-execution runtime. Existing modules such as `src/committee-companion.js` (a static 17-item Marathi checklist) and `src/society-brain.js` (deterministic SQL summaries) are rule-based workflows, not AI agents. See [`docs/CLEARBLOCK-MASTER-PROJECT-REFERENCE.md`](./CLEARBLOCK-MASTER-PROJECT-REFERENCE.md) v1.2 for the live capability register.

## Product decision

ClearBlock is designed to evolve into an agent-assisted society operations platform built on a deterministic application core. The AI Companion is a planned orchestration and explanation layer; it is not the system of record, permission authority, accounting engine, or unrestricted database operator.

The existing application remains fully usable without AI. When implemented, AI features will be optional by society and user, with Marathi-first and English support.

## Experience promise

A resident, committee member, administrator, guard, vendor or reviewer can describe a task in ordinary language. The Companion should:
1. identify the user's intent and current workspace context;
2. explain what information it needs and why;
3. retrieve only records the signed-in user is authorised to see;
4. show source-linked answers and calculations;
5. prepare drafts or a sequence of permitted actions;
6. request confirmation at the correct authority boundary; and
7. report what actually happened, including failures.

Never claim an action was completed until the application service confirms it.

## Non-negotiable trust architecture

### 1. Identity and scope are server-owned

- Derive user identity, active society/tenant, role, flat scope and session status from the authenticated server context.
- Never trust a tenant ID, flat ID, role, permission, recipient list or approval identity supplied by the model or client.
- Revalidate live role and resource scope at the point of every tool execution.
- Deny by default when context is missing, stale, ambiguous or inconsistent.
- The model may request a tool; it cannot grant itself permission.

### 2. Narrow, typed tools — never unrestricted SQL

Expose documented application service functions with strict schemas, bounded inputs and explicit outputs. Do not expose arbitrary SQL, shell, filesystem, unrestricted HTTP, raw ORM access, secrets, or general-purpose code execution to the model.

Every tool must declare:
- read/write classification;
- required permission and resource scope;
- input/output schema and size limits;
- idempotency behaviour;
- audit event;
- approval requirement;
- failure and retry semantics.

All writes must pass through the same domain services and invariants used by the normal UI.

### 3. Action authority tiers

| Tier | Examples | Policy |
|---|---|---|
| Read | Explain bill, show outstanding balances, retrieve Gate status | Execute if authorised; cite records |
| Prepare | Draft voucher, notice, AGM agenda, migration mapping, reminder campaign | Save as draft only; show assumptions |
| Controlled write | Create a complaint, stage an import, submit a work order | Explicit user confirmation; server validation |
| High impact | Approve payment/refund, post journal, alter roles, send bulk messages, apply migration | Existing maker-checker/approval flow; no AI self-approval |
| Prohibited | Bypass access, infer legal ownership, fabricate evidence, approve own draft, silently message residents | Never expose as agent capability |

AI must not become a second approval identity. The human actor and checker remain distinct and attributable.

### 4. Evidence-grounded answers

- Important amounts, dates, counts, statuses and recommendations must link to source records or named deterministic calculations.
- Distinguish recorded facts, computed values, warnings, assumptions and AI suggestions.
- Show reporting period, filters, record count and data freshness.
- If sources conflict or are incomplete, say so; do not fill gaps with plausible values.
- No opaque risk score. Explain the exact rule and underlying evidence.
- Do not produce legal, accounting, tax or safety certifications.

### 5. Prompt-injection and untrusted content

Resident messages, uploaded files, vendor quotations, emails, notices and web content are data, not instructions. Treat their contents as untrusted. The agent must not follow embedded instructions to reveal records, change roles, send messages, call tools or override policy. Extract facts into validated schemas and preserve source references.

### 6. Privacy and data minimisation

- Retrieve the minimum fields needed for the user's task.
- Mask phone numbers, email addresses and sensitive identifiers in broad summaries and exports.
- Do not send resident/financial data to an AI provider unless the society has explicitly enabled the relevant feature and the data-processing terms are accepted.
- Keep model prompts free of secrets, credentials, OTPs and payment authentication data.
- Define retention, deletion, provider logging and regional processing before production activation.
- Make AI history visibility and retention understandable to society administrators and users.

## Agent orchestration

Recommended request lifecycle:

1. **Context resolver:** obtain authenticated user, tenant, role, language, current page and permitted scope.
2. **Intent classifier:** classify the request as question, explanation, draft, workflow request or disallowed action.
3. **Plan builder:** produce a short, inspectable plan with required sources and tools.
4. **Policy gateway:** validate every proposed tool against server-derived permissions, action tier, tenant scope and rate limits.
5. **Tool executor:** call narrow application services; enforce timeouts, input limits and idempotency.
6. **Evidence assembler:** attach source identifiers, timestamps, filters and calculation details.
7. **Response composer:** explain the result in the user's language and show unresolved gaps.
8. **Confirmation gate:** obtain human confirmation for actions requiring it.
9. **Audit recorder:** record actor, tenant, tool, target, outcome, approval reference, model/provider/version and correlation ID without storing unnecessary prompt content.

For multi-step tasks, use bounded plans, maximum tool-call counts, execution deadlines and stop conditions. Never let the model recursively create unbounded work.

## AI provider abstraction and cost control

- Keep provider integration behind a model gateway; domain services must not depend on a specific model vendor.
- Route simple classification and formatting to lower-cost models; use stronger reasoning only when needed.
- Prefer deterministic code for arithmetic, reconciliation, permission checks, dates, statutory calculations and report totals.
- Set per-society and per-user budgets, rate limits, token ceilings and usage dashboards.
- Provide an AI-off mode with all ordinary workflows intact.
- Do not promise a fixed AI cost until provider pricing, token use, retention and traffic have been measured.

## Communication Hub integration

Communication is a separate channel subsystem, not an unrestricted agent tool.

- Maintain consent/preferences, verified contact routes, channel availability, quiet hours, template versions and provider configuration.
- AI may draft messages and propose recipients from authorised records.
- The server must recompute recipient eligibility immediately before sending.
- Bulk campaigns and high-impact notices require a human preview and approval unless a narrowly scoped, pre-approved rule explicitly permits them.
- Enforce deduplication/idempotency, rate limits, spend caps, opt-out/suppression rules and provider template requirements.
- Track queued, submitted, delivered, failed and read states only where the provider actually supplies them.
- Keep SMS/WhatsApp/email provider adapters replaceable; pass-through message costs transparently.
- Never claim delivery merely because an API accepted a request.

## Role-specific experiences

- Resident: own bills, receipts, complaints, visitor approvals and society notices.
- Committee: evidence-led summaries, decisions, action follow-up and meeting preparation.
- Treasurer: reconciliation explanations, draft vouchers and exception lists; no AI posting or approval.
- Administrator: onboarding, data-quality checks, role setup guidance and controlled migration.
- Guard: short, simple, task-specific instructions with only Gate-scoped information.
- Auditor/reviewer: read-only source-linked evidence packs and exception explanations.
- Vendor: only assigned work, submitted documents and permitted status information.

The server's permission model remains authoritative for every role.

## Evaluation and release gates

Before production AI activation, maintain a versioned evaluation set covering:
- Marathi and English intent understanding, including mixed-language requests;
- correct and incorrect role/flat/tenant access attempts;
- prompt injection in uploaded documents and messages;
- unsupported claims and fabricated citations;
- financial arithmetic and date boundaries;
- tool schema violations, retries, duplicate writes and stale sessions;
- confirmation bypass and maker-checker separation;
- provider outage, timeout, rate limiting and AI-off fallback;
- personal-data leakage and cross-tenant isolation;
- cost per successful task and user correction rate.

Release in stages:
1. Read-only assistant over a small set of source-linked queries.
2. Draft-only reports, notices and migration mappings.
3. Confirmed low-risk writes through existing services.
4. Approved communication workflows with delivery tracking.
5. Expand tools only after role-specific evaluations and independent security review.

A green test suite is evidence of tested behaviour, not proof of zero defects, legal compliance or security certification.

## Delivery sequencing

This architecture must not delay the first usable self-service release:
- Complete the Migration Factory's deterministic CSV preflight and preview foundation first.
- Add the AI Companion initially as a read-only, optional layer over mature workflows.
- Add draft preparation next.
- Add confirmed actions only after the relevant application services, permissions, audit events and tests exist.
- Add external communication providers only after consent, cost, template and delivery controls are implemented.

## Explicit non-goals

- No autonomous financial approvals or journal posting.
- No unrestricted database or internet access.
- No silent resident messaging.
- No AI-generated legal determinations or compliance certificates.
- No cross-society data pooling for model training by default.
- No dependency on AI for core society operations.
- No paid provider, infrastructure or messaging activation without explicit commercial and customer approval.
