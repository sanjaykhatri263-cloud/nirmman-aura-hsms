# Delivery and merge governance

This policy governs pull-request delivery for ClearBlock / Nirmman Aura HSMS. It is intended to reduce review queues without weakening security, financial, data-integrity or production controls.

## 1. Automatic merge within 24 hours

A pull request is eligible for merge within 24 hours after all conditions below are met:

1. The total changed-line count is **under 400** (GitHub additions + deletions).
2. All required CI checks are green on the exact current PR head SHA.
3. The PR has at least one **formal independent GitHub APPROVE** from a reviewer other than the PR author. A COMMENTED review, author self-review, CI pass or informal chat response is not an approval.
4. The review applies to the exact current head. Any subsequent push invalidates the prior exact-head approval until the changed head is reviewed.
5. The PR is based on the current intended base, has no unresolved review threads, no merge conflicts, and no known blocking findings.
6. The change is routine and reversible, with no material change to security, access, financial treatment, data retention or production behaviour.

When all conditions are satisfied, the maintainer may merge within 24 hours without requesting another founder confirmation. Prefer squash merge for small, self-contained changes. Record the exact head SHA, review and CI evidence in the PR before merging.

## 2. Explicit founder approval remains required

The automatic rule does **not** apply to changes involving:

- Authentication, authorization, permissions, roles, access policy or security/privacy boundaries.
- Money, accounting rules, rates, opening balances, member balances, deposits, interest, GST, TDS, tax or statutory treatment.
- Database/schema migrations, destructive data changes, real-member or real-bank data, data imports, retention/deletion or irreversible transformations.
- Backup restoration, recovery, key rotation or other restore-sensitive operations.
- Production deployment, production configuration or live operational cutover.
- Payments, refunds, chargebacks, payment-provider callbacks or movement of funds.
- External notifications or communications to members, residents, vendors or authorities.
- New credentials, secrets, paid infrastructure, recurring spend or billing changes.
- Legal/statutory filings or decisions requiring CA, advocate, committee or other professional authorization.

These require the applicable independent review and explicit founder approval even when the diff is small and CI is green.

## 3. Review-size and PR structure

- Keep each reviewable PR below 400 changed lines wherever practical.
- Split security/privacy corrections from feature work so each can be reviewed and accepted independently.
- Split large features into narrow vertical slices with clear boundaries and test evidence.
- Do not hide a security, privacy, permission or accounting change inside a large feature bundle.
- A PR over the limit remains draft or is parked and split; green CI does not waive the limit.

## 4. PR queue and parking

- Maintain at most **two open PRs**: one active implementation PR and one review/integration PR.
- Do not close a PR without a written reason, the preserved branch/head SHA, and a dated revisit checkpoint.
- A parked PR is closed and unmerged for queue management only. Its branch and commits must be preserved.
- A parked PR does not silently return to the active queue. Reopen it only at its recorded revisit checkpoint and when a PR slot is available.
- Do not delete branches or rewrite history when parking work.

## 5. Evidence freshness

After every push, refresh the PR description's evidence block directly from GitHub. It must state:

- Base branch and exact base SHA.
- Head branch and exact current head SHA.
- Commit count, changed-file count, additions and deletions.
- Exact-head push and pull-request CI run links and conclusions.
- Independent review state and outstanding blockers.

Never copy forward stale counts, SHAs or CI results. A green run on an earlier SHA is not evidence for the current head.

## 6. Independent review handoff

Whenever independent review is required, the engineering lead must immediately provide the founder with a ready-to-copy Antigravity review prompt. The prompt must identify the repository, PR, exact base/head SHAs, review scope, required evidence and output format. It must require read-only review unless implementation is separately authorized.

Do not claim a review was assigned, completed or approved without evidence. The returned review must be assessed, findings tracked, fixes verified, and the final exact head reviewed again after material changes.

## 7. Merge is not deployment

Merging code does not authorize production deployment, real-data intake, external notifications, payments or statutory use. Those remain separate release gates with their own approvals and evidence.

## 8. Required PR checklist

Before merge, confirm:

- [ ] Under 400 changed lines, or explicit exception recorded and approved.
- [ ] Exact-head CI green.
- [ ] Formal independent APPROVE on exact head.
- [ ] Review threads resolved and no blocking findings.
- [ ] No explicit-founder-approval category is affected, or approval is recorded.
- [ ] PR evidence block refreshed from GitHub.
- [ ] Merge does not exceed the two-open-PR queue policy.
- [ ] Deployment and real-data gates remain separately controlled.
