# AI Companion implementation inventory — v1

**Inspection baseline:** `e633e76210e0f18273ae5dbb6bdfa8d3f463f1a5`  
**Date:** 27 December 2026  
**Classification:** Static repository inventory; no runtime test, provider connection, AI evaluation, security review or production approval.

## Executive finding

The repository contains useful deterministic operational-intelligence and committee-guidance features, plus a written AI Companion trust architecture. The inspected implementation does **not** establish a live generative-AI Companion, model gateway, provider adapter, agent/tool executor or AI evaluation harness.

Do not describe the current deterministic features as an LLM/agent implementation. The first AI release remains a future, separately gated workstream.

## Evidence inspected

- Complete recursive Git tree at the inspection baseline; reviewed all `src/` paths and test filenames for AI/agent/model/prompt/companion implementation candidates.
- `package.json`: Node.js 22, zero runtime dependencies; no AI SDK/provider package or AI-specific script.
- `src/app.js`: application wiring imports `society-brain.js` and `committee-companion.js`; no AI gateway or agent executor is wired in the application request lifecycle.
- `src/config.js`: inspected configuration surface includes notification configuration; no model/provider configuration was found in this file.
- `src/society-brain.js`: deterministic SQL-backed operational snapshot and rule-built attention queue; GET route `/admin/society-brain`; page explicitly describes itself as read-only operational intelligence.
- `src/intelligence.js`: deterministic signals assembled from explicit rules and current records; human review is required.
- `src/committee-companion.js` and `tests/committee-companion.test.js`: persistent committee task catalogue, human ownership/evidence/review workflow and snapshot calculations; not a generative assistant.
- `src/committee-mentor.js`: configurable onboarding guidance and handholding state; no model invocation was identified in the inspected module.
- `docs/ai-companion-trust-architecture.md`: architecture and release gates exist, including server-owned identity/scope, narrow typed tools, source-linked evidence, prompt-injection handling, provider privacy/cost controls, AI-off fallback and staged release.
- `docs/architecture.md` and `docs/product-roadmap.md`: deterministic application core and planned AI-first optional layer; no production AI capability claim.

This is a targeted static inventory of the listed files and repository tree, not a formal exhaustive security audit or proof that no AI-related string exists anywhere in every file.

## Capability classification

| Capability | Current evidence | Classification |
|---|---|---|
| Rule-based operational intelligence | `society-brain.js`, `intelligence.js` | Implemented deterministic logic; existing test coverage must be evaluated separately |
| Committee onboarding task companion | `committee-companion.js` plus focused tests | Implemented human workflow, not AI |
| Configurable committee mentor guidance | `committee-mentor.js` | Static/configurable guidance, not AI |
| AI trust architecture | `docs/ai-companion-trust-architecture.md` | Design/documentation only |
| Model gateway/provider adapter | No implementation candidate identified in inspected tree/config | Not established |
| Authenticated context resolver and policy gateway for model tools | No AI-specific implementation identified | Not established |
| Typed AI tool registry/executor and evidence assembler | No AI-specific implementation identified | Not established |
| AI prompt-injection and cross-role evaluation harness | No AI-specific test suite identified | Not established |
| AI provider privacy, retention, budget and outage controls | Architecture requirements documented; runtime controls not established | Not established |
| Marathi/English model evaluation and AI-off fallback | Requirements documented; evaluation evidence not identified | Not established |

## Recommended sequence

1. **Do not connect a paid or external model yet.** No provider, key, data-transfer agreement, retention setting, budget or recurring spend is authorised by this inventory.
2. Complete deterministic Migration Factory and pilot acceptance prerequisites before making AI a dependency.
3. Define a small read-only query catalogue with typed inputs/outputs, source IDs, freshness, filters, row limits and explicit permission mapping. Keep calculations in deterministic domain services.
4. Add a server-derived context resolver and policy gateway before any model can request tools. Never accept role, society, flat or recipient scope from model output.
5. Build a synthetic-only evaluation harness for Marathi/English, role/tenant isolation, prompt injection, fabricated citations, stale sessions, tool schema abuse, timeouts and AI-off fallback.
6. Obtain independent security review and explicit founder/customer approval before provider integration or sending any member, identity or financial data to a model.
7. Start with read-only, optional, source-linked answers. Draft-only workflows and confirmed writes are later release stages, each requiring separate service invariants, tests and approval gates.

## Boundaries

- This inventory changes no application behaviour.
- No secrets, credentials, provider accounts, paid services, prompts, model calls, resident data or financial data were accessed or transmitted.
- No workflow, permission, deployment, production setting or repository security setting was changed.
- The existing application must remain fully usable with AI disabled.
- This document is not an AI readiness certification, privacy assessment, security sign-off or production activation request.
