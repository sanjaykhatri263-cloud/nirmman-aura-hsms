# ClearBlock Parallel Delivery & Visual Experience Blueprint

**Status:** Proposed operating blueprint; not an implementation, visual release, or approval to merge/deploy.  
**Applies to:** ClearBlock A-to-Z; first configured society Nirmman Aura HSMS.

## 1. Why two-agent delivery

Use ChatGPT and Antigravity as parallel contributors with non-overlapping ownership. Parallelism is useful only when each assignment has a bounded scope, explicit file ownership, acceptance tests, and an integration point. Two agents editing the same files or independently changing architecture creates merge conflicts and hidden defects rather than speed.

### ChatGPT — product, architecture and integration lead
- Own product outcomes, prioritisation, acceptance criteria, architecture decisions and founder decision briefs.
- Decompose work into independent work packets and nominate file ownership before implementation.
- Review code and tests critically; challenge security, privacy, financial correctness, accessibility and failure paths.
- Maintain the evidence ledger, progress measures and release recommendation.
- Do not claim implementation, review independence, test success or deployment without evidence.

### Antigravity — implementation and engineering agent
- Implement only an explicitly assigned work packet in its own Git branch.
- Avoid files owned by another active packet unless the assignment explicitly transfers ownership.
- Add tests and run the relevant focused and full test suites.
- Submit a PR with problem, scope, files changed, exact base/head SHA, test commands/results, screenshots where relevant, limitations and rollback notes.
- Never merge to main, deploy, alter live customer data, send notifications or create paid resources without explicit founder approval.

### GitHub — integration contract
- One issue/work packet → one branch → one PR.
- PRs identify exact base SHA and must be rebased/retested when that base changes.
- CI is necessary but not sufficient; security/privacy and financial changes receive human review.
- Integration order: dependency PRs first, then feature PRs, then visual polish that depends on the stable component structure.
- ChatGPT reviews the diff and evidence; the founder approves consequential merges/releases.
- No direct edits to main. No two agents share a branch.

## 2. Parallel work lanes

| Lane | Primary owner | Suggested scope | Keep separate from |
|---|---|---|---|
| A. Restore safety | ChatGPT spec/review; Antigravity implementation | Master-key preflight, failure-atomic restore, fault-injection tests, recovery verification | UI redesign |
| B. Visual system | Antigravity implementation; ChatGPT design/acceptance review | Tokens, navigation, dashboard cards, status indicators, mobile refinement | Backup internals |
| C. F10 privacy | ChatGPT policy/spec; Antigravity only after approved requirements | Explicit financial entitlements and route-level regression tests | Unapproved assumptions about ownership/title |
| D. Pilot simulation | ChatGPT scenario design; Antigravity harness implementation | Synthetic billing/payment/reversal/recovery scenarios | Production/pilot data |
| E. Integration assurance | ChatGPT | Cross-PR review, regression matrix, exact-SHA evidence | Self-certification by implementer |

**Immediate sequence:** keep restore implementation and visual-system implementation in separate branches. Resolve F10 policy before implementing its enforcement. Do not let visual work conceal or bypass release blockers.

## 3. Visual direction: "Aurora Signal"

The product should feel like a premium, trustworthy society command centre: clear, calm, modern and distinctly recognisable. Neon is a controlled signal layer, not the base colour of every screen.

### Core palette proposal
- Midnight ink: `#0B1730` — dark-mode foundation and premium shell.
- Clear blue: `#1769E8` — primary action and navigation accent.
- Electric cyan: `#21D4E8` — active/live/focus accent, used sparingly.
- Aurora teal: `#19B98A` — verified/completed/healthy accent.
- Signal violet: `#8B5CF6` — AI/assistant identity, never confused with success.
- Warm amber: `#F2B84B` — attention / pending review.
- Alert coral: `#E45B68` — errors and destructive risk.
- Light surfaces: `#F3F6FA` / `#FFFFFF`; dark surfaces: `#0B1730` / `#102344`.

Semantic states (good, warning, bad, info) must remain distinct from brand accents. Never use neon green to imply a financial transaction is correct unless the underlying verification actually passed.

### Where neon/effects add value
1. **Control Tower:** restrained cyan/teal edge glow on the currently selected module; a small live pulse only for genuinely live activity.
2. **AI Companion:** violet/cyan identity, subtle halo around its entry point, clear "AI suggestion" label and visible source/evidence references.
3. **Progress and readiness:** luminous progress line or ring only when the percentage is computed from accepted evidence; always show the numerator/denominator and gate status.
4. **Priority actions:** high-contrast primary button, subtle hover elevation, visible keyboard focus.
5. **Charts:** restrained blue-to-teal gradients; labels and values remain readable without relying on colour alone.

### Where effects should not be used
- Dense accounting tables, receipts, ledgers, audit exports or legal notices.
- Every card, every border, every icon, or all text.
- Red/green alone to communicate meaning.
- Continuous animation, flashing, pulsing or parallax.
- Decorative effects that reduce contrast, battery life, performance or screen-reader clarity.

### Accessibility and performance rules
- Keep WCAG AA contrast as a minimum target for text and controls; test actual colour pairs.
- Preserve visible keyboard focus and 44px minimum touch targets.
- Respect `prefers-reduced-motion`; no information may depend on animation.
- Prefer CSS gradients, borders and small shadows over canvas, video backgrounds or heavy animation libraries.
- Provide light and dark modes; finance-heavy workflows should default to the calmer light presentation unless user preference says otherwise.
- Test on low/mid-range Android devices, narrow screens, Marathi/Devanagari text, zoom and keyboard navigation.
- Neon accents must not alter meaning of semantic success/warning/error states.

## 4. Design acceptance checklist

- A first-time committee member can identify current society, current role, outstanding tasks and urgent risks within 10 seconds.
- Every status has both a text label and a non-colour visual cue.
- Primary actions are visually distinct; destructive actions require confirmation and are never neon-styled as attractive shortcuts.
- Tables remain calm, dense-but-readable, responsive and export-friendly.
- AI suggestions are visually distinguishable from verified records and human-approved actions.
- Loading, empty, error, offline and permission-denied states are designed—not omitted.
- Light/dark, Marathi/English, reduced motion, contrast, touch target and mobile overflow checks pass.

## 5. Parallel execution protocol

Each work packet must include:
1. Customer problem and expected outcome.
2. Exact allowed files/areas and prohibited adjacent areas.
3. Base branch and base SHA.
4. Acceptance criteria and tests.
5. Security/privacy/financial impact classification.
6. Required screenshots or evidence.
7. Rollback plan and known limitations.

Before integration:
- Confirm the PR base is current and ancestry is correct.
- Review changed files for scope creep, secrets, generated files and unrelated formatting.
- Run focused tests, full suite and relevant security checks on the exact head SHA.
- Check accessibility and mobile evidence for UI work.
- Review failure modes and rollback, not just happy paths.
- Record CI run URL/result and exact SHA in the Release Evidence Ledger.

## 6. Founder dashboard metrics

Keep these measures separate:
- **Full-vision maturity:** provisional product maturity; only increases with working, tested, accepted capabilities.
- **Pilot readiness:** mandatory pilot gates; any no-go blocker overrides the percentage.
- **Customer outcomes:** measured after real, consented pilot use (time saved, retrieval speed, traceability, task independence, support burden).
- **Delivery throughput:** accepted work packets per week, rework rate, escaped defects and review latency. Do not optimise for PR count or lines of code.

## 7. Safety boundary

This blueprint does not authorise merge, production deployment, paid infrastructure, real customer-data migration, payment execution, external notifications, or adoption of F10 financial-access policy. Founder approval remains mandatory for consequential actions. Statutory/accounting/legal questions require qualified human review.
