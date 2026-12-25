## Purpose
<!-- One narrowly scoped outcome. Link the issue and permanent roadmap step IDs. -->

## Scope
- Roadmap steps:
- Risk class: low / normal / security / privacy / finance / migration / restore / production
- Pilot grade: supervised pilot / world-grade
- Feature flag or rollback plan:

## Acceptance criteria
- [ ] Each acceptance criterion from the issue is met.
- [ ] Tests cover success, denial, failure and relevant boundary cases.
- [ ] English and Marathi behaviour is checked where user-facing text changes.
- [ ] Phone and desktop layouts are checked where UI changes.
- [ ] No real member, bank or production data is included.

## Evidence
- Test workflow URL and exact commit:
- Security / secret scan:
- Accessibility / route-permission / finance checks (as applicable):
- Screenshots or test artifacts:
- Known limitations:

## Risk and release controls
- [ ] No unrelated refactor or scope expansion.
- [ ] No secrets, personal data or customer configuration added.
- [ ] Migrations are forward-only and rehearsed on synthetic/anonymised data.
- [ ] Security, permissions, finance, privacy, migration, restore or production changes have independent review and human approval.
- [ ] No production deployment, external notification, payment or paid resource action is implied by this PR.

## Reviewer decision
- [ ] Automated checks are green on this exact head SHA.
- [ ] Required independent review is complete (author self-review does not count).
- [ ] Evidence links are present and reproducible.
