# Iteration 16 — Evidence-led decision dossier

## Purpose
Give a committee member, secretary, treasurer, reviewer or auditor one printable, source-linked account of a material society decision: what was proposed, what authority was recorded, which alternatives were considered, what was committed, what was delivered, what remains uncertain, and who must verify closure.

This is decision support, not an automated recommendation, legal opinion, statutory audit, vendor rating or payment instruction.

## Product principle
**A decision is only as strong as its evidence, alternatives, authority and follow-through.** ClearBlock must distinguish *not recorded*, *recorded but unverified*, *verified*, *disputed* and *not applicable*. Missing evidence must never be silently converted into a negative finding or a green status.

## Existing authoritative sources
The dossier reads from and links back to existing registers. It must not create shadow copies.

| Dossier section | Authoritative source |
| --- | --- |
| Requirement, scope, budget ceiling, required-by date | Procurement requirement |
| Decision authority, meeting, resolution outcome and evidence | Governance / resolution register |
| Alternatives, vendor quotations, quote validity and declarations | Procurement quotation register |
| Award, vendor, approved amount and purchase-order status | Purchase order |
| Received, inspected, accepted and rejected value | Delivery and inspection register |
| Invoice submitted, pending, disputed and verified | Vendor invoice register |
| Contract terms, obligations, visits and renewals | Contract and service-obligation registers |
| Asset history, repeat repairs, downtime and service events | Asset lifecycle / reliability registers |
| Related work orders and approved voucher references | Work-order and finance registers |
| Owners, due dates and closure evidence | Committee action / resolution execution registers |

## Dossier structure
1. **Decision identity** — stable dossier reference, requirement title, scope, created date, owner and last refreshed timestamp.
2. **Authority** — linked passed resolution where present, meeting reference, resolution evidence and source link. An absent link is an explicit review question, not proof that authority does not exist.
3. **Alternatives considered** — each quotation as a separate option with source reference, vendor, base amount, tax, total, validity, delivery lead time and available evidence. Do not assume the lowest headline price is best.
4. **Comparability** — show which dimensions are actually available: scope coverage, exclusions, warranty, response time, service levels, delivery time, taxes, recurring charges and evidence. Missing dimensions are marked not recorded; never impute values or generate an opaque composite score.
5. **Decision rationale** — preserve recorded committee rationale and conflict declarations. If rationale is absent, prompt for a human explanation; do not invent one.
6. **Commitment** — purchase-order vendor, scope reference, approved amount, budget ceiling, variance and purchase-order status.
7. **Delivery & acceptance** — received, inspected, accepted and rejected amounts shown separately, with evidence references and independent checker identity where recorded.
8. **Invoice assurance** — submitted, pending, disputed and verified invoice values shown separately. Verification is not payment.
9. **Lifecycle consequences** — linked contracts, obligations, service visits, asset history, repeat breakdowns, downtime and linked work-order/voucher evidence. Preserve source-level date ranges and attribution limitations.
10. **Open questions & next actions** — each item has a reason, source link, accountable owner if recorded, due date if recorded and a clear human review step.
11. **Closure** — distinguish operational completion, evidence submission, independent verification and committee acceptance. Never infer one from another.

## Decision-quality rules
- Compare total cost only when quote scope, tax basis and period are comparable; otherwise label the comparison not like-for-like.
- Keep one-time cost, recurring contract value, approved commitment, accepted delivery, invoice value and paid voucher value as separate measures.
- Do not double-count related invoice, voucher, service-event and asset-cost records.
- Do not infer vendor quality from a small or incomplete sample. Show counts, date range, sample limitations and unresolved disputes.
- A warranty or service-level term is only present when a source document or verified register field supports it.
- A passed resolution is a recorded outcome, not a universal legal validity certificate.
- Do not create a universal three-quotations rule; surface policy-specific requirements only when a verified society rule or approved procurement policy is available.
- Do not rank, blacklist, auto-select, renew or award vendors.
- Do not treat an empty register as proof that no real-world work, quote, payment or obligation exists.
- Every displayed figure must have a defined source, unit, date range and stage.
- Every conclusion must be reproducible from source records and deterministic rules.

## Safety, permissions and privacy
- Initial implementation is read-only and requires the same admin.view access as underlying committee oversight views; every linked source register retains its own write permissions.
- Never expose member personal data, bank details, credentials, OTPs or unrelated flat information.
- Do not add new write routes, approval paths, notifications, payments or database tables for the first release.
- Escape all user-controlled text through existing HTML helpers.
- Bound source queries and output sizes; make truncation visible.
- Printable/exported output must carry the generated timestamp, source date ranges, caveats and stable source references.
- Do not claim tamper-proof export unless the export itself is cryptographically sealed and independently verifiable.

## Acceptance tests
1. Empty database produces a useful empty state and no invented recommendations.
2. Missing authority link is a review prompt, not an invalidity finding.
3. A lower quote is not automatically recommended where scope, tax, validity or warranty dimensions are missing or incomparable.
4. Different quote currencies or tax bases are not compared as if equivalent.
5. Received, accepted, invoiced, verified and paid amounts remain distinct and are never summed into a fabricated total spend.
6. Rejected delivery, pending inspection, disputed invoice and overdue contract obligation remain individually visible.
7. Legacy name-matched voucher attribution is labelled indicative and not promoted to verified vendor linkage.
8. Repeated breakdown history is shown with the source date range and is not described as a predictive failure probability.
9. A dossier refresh changes when source records change; it never mutates those records.
10. A user without the required role cannot access the dossier route or underlying source data.
11. User-supplied strings are escaped; long datasets are bounded and disclose truncation.
12. Print output preserves source references, stage definitions, unresolved questions and limitations.

## Release gates
- Confirm every SQL field against the current schema before implementation.
- Add deterministic unit/integration tests for missing, conflicting, stale and partial evidence.
- Test permission denial and no-source-mutation assertions.
- Run the full Node test suite and public sample-data build.
- Review Marathi-first wording with a non-technical society user.
- Keep the public demo fabricated-data-only.
- Production release remains blocked until society-specific source records, security/privacy review, backup restore drill, role matrix and operational acceptance are complete.

## Explicit non-goals
No AI-generated vendor score, predictive claim, legal quorum determination, statutory compliance certification, automatic procurement award, contract renewal, payment, accounting posting, or production data migration.
