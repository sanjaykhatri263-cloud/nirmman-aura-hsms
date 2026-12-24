# ClearBlock — Private Source and Public Demo Cutover Plan

**Status:** Proposed operating plan; not an execution authorization  
**Prepared:** 24 December 2026  
**Applies to:** ClearBlock source repository, GitHub Pages demo, Render static demo, related deployment credentials and public references

## 1. Decision

Separate the product's engineering source from its public demonstration.

- **Private engineering source:** a new, access-controlled ClearBlock repository containing the reviewed application source, tests, migrations, deployment templates and engineering history created from a clean, reviewed snapshot. Customer-specific deployment configuration and real society records remain outside Git.
- **Public demo artifact:** a separate public repository containing only the generated static, synthetic-only demo output. It contains no application source, tests, migrations, private configuration, workflow secrets, source maps, backup files or real customer records.
- **Public hosting:** GitHub Pages and/or Render serve only that artifact repository. Keep one designated public demo URL as the canonical public showcase; redirect or retire old public URLs only after the replacement has passed the acceptance gate.
- **Legacy public source repository:** treat as exposed. It is not the long-term source of truth. After a reviewed migration and explicit approval, restrict/archive it and assess history/forks separately.

A visibility toggle on the existing repository is not sufficient remediation: it does not erase public copies, forks, clones, cached artifacts or the historical commits that were already exposed.

## 2. Verified starting state

As of 24 December 2026:

1. The existing GitHub repository is public; `main` was confirmed unprotected and required checks were off.
2. The public branch inventory returned 201 branch refs. This is a ref count, not a completed content scan.
3. Current `main` still contains customer-identifying society information in `config/society.json` and `README.md`. The corresponding forward fixes exist in draft PR #197.
4. A historical commit containing a source-transcribed committee roster is an ancestor of current `main`. PR #198 removes the roster from the current seed script, but does not erase its history.
5. The GitHub Pages artifact from run `51492445488`, built from main SHA `85373e2388e75b22d475f34ddfade885c5a7aae5`, was inspected: 433 files; the customer society name appeared 887 times across 427 files; locality/district text appeared 16 times across 16 receipt pages. This targeted scan is not a complete PII classifier.
6. The Render workspace has one public static demo site and no live application web service. The static site tracks this repository's `main`, has commit auto-deploy enabled, and its latest observed live deploy is two commits behind current main with trigger recorded as `api`.
7. The Pages workflow deploys on pushes to `main`. A merge to main can therefore publish a new Pages artifact. Render's current auto-deploy configuration can also publish from main.
8. `render.yaml` describes a proposed paid live service and persistent disk; it is configuration, not a provisioned service. This plan does not authorize creating it.

## 3. Non-negotiable constraints

- No merge to the legacy `main`, production deployment, Pages publication, Render deploy, repository creation/visibility change, repository rename, DNS change, history rewrite, branch deletion, credential rotation or paid infrastructure action is authorized by this document.
- Do not import any real society/member/vendor/committee data into either repository or public demo.
- Do not copy the complete exposed Git history into the new private source repository. Start from a reviewed, sanitized source snapshot and record the exact source commit and file manifest.
- Do not treat a private repository as a substitute for revoking exposed credentials. If a credential is found in any public ref or artifact, treat it as compromised and rotate/revoke through its owner.
- Preserve evidence before cleanup. Do not delete the legacy repository or artifacts before exposure inventory, preservation and approved containment.
- All cutover steps must have a named operator, reviewer, exact SHA, timestamp, command/action evidence and rollback route.

## 4. Phase A — Freeze and preserve

**Goal:** prevent accidental publication while preserving evidence.

1. Export and record the current repository metadata, all branch/tag refs, open PRs, workflows, Pages configuration, Render service configuration and deploy history.
2. Record the current Pages URL, Render URL, DNS/custom-domain settings (if any), linked OAuth/GitHub App installations, deploy keys, Actions secrets/variables names (never values), collaborators, teams, webhooks and external integrations.
3. Preserve the currently published Pages artifact and relevant deployment logs in a controlled evidence location. Record hashes and access controls; do not republish the artifact.
4. Prepare a publication freeze for both existing hosts. Before any source merge, an authorized operator must disable Render auto-deploy and prevent Pages deployment (for example, a reviewed workflow change or an environment approval gate). Verify the freeze with a harmless controlled change or settings evidence; do not assume a UI toggle worked.
5. Do not merge PR #197, #198 or #182 into legacy main while either host can publish automatically. PR #197/#198 CI success does not remove this deployment hazard.

**Exit evidence:** signed-off publication freeze, preserved artifact hashes, settings screenshots/API output, exact current production/public SHAs and a rollback contact.

## 5. Phase B — Complete exposure inventory

**Goal:** understand what must be contained, not just what is visible on current main.

1. Obtain a complete clone or Git bundle of all reachable refs using an authorized Git client. Enumerate all 201 branch refs, tags, PR refs and default-branch history; do not infer a clean result from code-search results.
2. Scan every reachable commit and tree for:
   - private keys, API tokens, OAuth credentials, database URLs, signing keys and backup/master-key material;
   - society registration/tax/bank/UPI identifiers;
   - member, committee, employee and vendor names, phone numbers, email addresses, flat identifiers, addresses and uploaded-document text;
   - screenshots, PDFs, spreadsheets, CSV exports, logs, test fixtures, seed files, sample data, source maps and generated static assets.
3. Scan GitHub Pages artifacts and every available deployment artifact; separately inspect Render-served output and build logs. Record exact artifact IDs, deploy IDs, SHA and hashes.
4. Inventory forks, public clones/mirrors known to the owner, issue/PR attachments, releases, caches and external copies where discoverable. State unknowns explicitly; a scan cannot prove that third parties did not copy public data.
5. Classify findings as credential, direct identifier, personal data, customer-confidential data, synthetic sample or false positive. Keep actual values out of issue comments and reports; use file path, commit SHA and redacted fingerprints.
6. If a credential is found, revoke/rotate it immediately through its owner, inspect use/access logs and record the incident response. History rewriting alone is not credential remediation.

**Exit evidence:** signed scan report, exact ref coverage, tool/version/command, finding register with redacted evidence, false-positive disposition, rotation evidence where applicable, and explicit residual unknowns.

## 6. Phase C — Build the clean private source repository

**Goal:** establish a clean source of truth without importing exposed history.

1. Create a new private repository under the agreed ClearBlock organization/account only after explicit approval. Use a neutral ClearBlock repository name; do not include any society/customer name in repository, branch, workflow, package or service identifiers.
2. Create a clean snapshot from a reviewed commit after PR #197/#198 changes have been independently inspected and all remaining customer identifiers are removed from tracked files. Port changes into the new repository as reviewed patches or a clean tree export; do not push the old full history.
3. Exclude local data, private configuration, database files, vaults, uploads, exports, generated PDFs, backups, .env files, credentials, personal screenshots and all real customer records.
4. Keep only safe templates: synthetic config, reserved example domains, fabricated people/flats/transactions, and documentation that makes the sample boundary explicit.
5. Add a repository-level secret/data gate and a generated-output gate. Ensure the gate covers tracked files, staged changes, tests, fixtures, docs and built artifacts.
6. Configure protected default branch: PR-only changes, at least one independent review, required CI checks, no force-push, no deletion, and least-privilege GitHub Actions permissions.
7. Recreate required GitHub integrations with least privilege. Revoke old deploy credentials only after replacement credentials are verified and the old integrations are no longer needed.
8. Record a source manifest: upstream legacy commit, list of included/excluded paths, patch IDs, scan report reference, toolchain versions and reproducible build command.

**Exit evidence:** private repository URL, clean initial commit SHA, branch-protection evidence, successful CI, secret/data scan, dependency inventory and independent reviewer sign-off.

## 7. Phase D — Build the artifact-only public demo repository

**Goal:** publish a useful demo without publishing the engineering source.

1. Create a separate public repository containing only the output of `scripts/build-demo.js` from the approved private source SHA. Do not copy source code, tests, migrations, scripts, workflows containing privileged secrets, configuration templates or old Git history.
2. Publish from a clean workspace. Use only fabricated resident, committee, vendor, financial, document and activity records. The demo banner and landing page must clearly state that it is static, synthetic and read-only.
3. Before publication, scan the entire generated directory for customer identity, names, addresses, emails, phone numbers, tax/bank/UPI identifiers, real document content, secret patterns, absolute local paths, source maps and unexpected file types.
4. Reject the artifact if any non-reserved email domain, non-synthetic identity, private configuration, credential pattern or unapproved file is found. Review every exception; do not merely suppress a failing check.
5. Verify forms cannot submit, send notifications, create real payments or call a live backend. Verify there are no API endpoints, cookies, server sessions, private data downloads or links to live member records.
6. Inspect a representative sample of every page family plus every receipt, PDF/download and document-preview path. Then run a complete automated link/asset audit and a second independent artifact scan.
7. Publish only the generated output. Preserve an immutable artifact hash, source SHA, scan report and deploy record.

**Exit evidence:** artifact repository commit SHA, full file manifest, scan results, visual/functional smoke test, link audit, and exact hosting deployment SHA.

## 8. Phase E — Host cutover

**Preferred target:** Render static site connected to the artifact-only public repository, with GitHub Pages either (a) also serving that artifact repository or (b) deliberately retired. Do not keep two independently generated copies with different source SHAs.

1. Confirm GitHub Pages plan/organization eligibility before choosing it as a deployment target. If Pages cannot publish from the private source pipeline without exposing source, deploy the public artifact repository or use Render as the single canonical demo.
2. Create a new neutral Render static site only after approval, connected to the artifact-only repository (not the legacy source repository). The build should not execute application source; publish the repository's static root.
3. Keep the existing public URLs live during validation. Verify TLS, redirects, mobile rendering, accessibility, noindex policy as intended, sample-only banner, static forms, all links/assets, receipt checks and no external side effects.
4. Compare the served files against the approved artifact manifest and hashes. A successful host build alone is not proof of content parity.
5. Switch canonical links only after the new site passes acceptance. Preserve the old URL with a neutral notice/redirect if appropriate; do not leave a customer-identifying hostname as the public product URL.
6. Disable or remove the legacy Pages/Render deployment only after the replacement is verified and an approved rollback window has elapsed. Preserve logs and evidence before retirement.
7. Never create the paid `nirmman-aura-hsms-live` service described by `render.yaml` as part of a demo cutover.

**Exit evidence:** new service ID and neutral URL, source/artifact SHA mapping, deploy logs, HTTPS check, route/link audit, visual smoke test, rollback test and explicit approval to switch traffic.

## 9. Phase F — Legacy repository containment

After the clean private source and public artifact are accepted:

1. Review all open PRs/issues, branch refs, tags, releases, forks, Actions artifacts, Pages artifacts, integrations and collaborators. Preserve required engineering evidence without carrying exposed personal data forward.
2. Port any still-needed engineering changes into the private repository as clean commits/PRs. Keep old PR URLs as historical references where possible; do not assume PRs migrate.
3. With explicit approval, change the legacy repository to private and archive it or otherwise restrict write access. If a new repository is the source of truth, update integrations and contributor guidance first.
4. Evaluate a history rewrite only after the all-refs scan and fork/clone assessment. If approved, rewrite the legacy repository's history to remove sensitive material, force-push only under a documented recovery plan, invalidate old refs/caches where possible, and clearly record that forks/clones may retain copies.
5. Do not delete the legacy repository as a shortcut. Deletion can destroy evidence and does not guarantee copies disappear.

**Exit evidence:** old repository access state, retained evidence index, list of known forks/copies and limitations, history-remediation decision, integration revocation list and final source-of-truth pointer.

## 10. Rollback and incident response

- **Before traffic switch:** if the candidate artifact fails, do not publish it; retain existing service and investigate. The existing service remains known-exposed, so this is a continuity fallback, not a privacy-safe fallback.
- **After traffic switch:** if the new site fails technically, restore the previous known-good synthetic artifact only if it has passed the same privacy scan. Never roll back to the known-exposed artifact simply to restore availability.
- **If customer data or a credential appears in the new artifact:** immediately stop publication, restrict access to the artifact repository/host where possible, preserve evidence, revoke exposed credentials, notify the data owner and follow the approved incident-response process. Do not silently overwrite the artifact and claim remediation.
- Keep immutable before/after hashes, deploy IDs, timestamps, operators and reviewer decisions.

## 11. Go/no-go checklist

Every item must be PASS with evidence, or the cutover is NO-GO.

| Gate | Required evidence | Initial state |
|---|---|---|
| Publication freeze | Render auto-deploy disabled and Pages deployment blocked/approval-gated; verified | NOT RUN |
| All-ref scan | All 201 refs plus tags/PR refs/history scanned; findings dispositioned | NOT RUN |
| Fork/copy inventory | Known forks, artifacts, mirrors and limitations recorded | NOT RUN |
| Credential response | Every discovered credential revoked/rotated and use reviewed | NOT RUN |
| Clean private source | Sanitized snapshot, no legacy exposed history, access controls protected | NOT RUN |
| Private source CI | Required tests, secret/data checks and demo build pass on exact SHA | NOT RUN |
| Artifact-only repo | Contains generated static files only; no app source or private files | NOT RUN |
| Artifact privacy scan | Full output scan and independent review pass | NOT RUN |
| Hosting parity | Served files match approved artifact manifest and SHA | NOT RUN |
| URL and identity | Neutral product-facing names and canonical links verified | NOT RUN |
| Rollback | Tested rollback to a privacy-approved artifact | NOT RUN |
| Founder approval | Explicit approval for repo creation/visibility, settings, merge, deploy and URL switch | NOT GRANTED |

## 12. Immediate next actions

1. Complete the full all-ref scan using an authorized Git clone/Git bundle workflow; connected code search is insufficient.
2. Independently review PR #197 and #198 diffs and confirm no other customer-identifying content remains in the current source tree.
3. Prepare the publication-freeze change list for Pages and Render, with exact settings and rollback instructions. Do not change settings until approved.
4. Prepare a clean-source file manifest and proposed neutral repository names, then request approval before creating repositories.
5. Do not merge, deploy, rename, privatize, archive, rewrite history or incur paid costs until the relevant explicit approval is given.

**Current decision: NO-GO for cutover.** The plan is ready for review; the evidence, publication freeze, clean private source and artifact-only host are not yet complete.

## 13. Follow-up audit evidence — 24 December 2026

A fresh check after the v1.7 plan produced the following evidence:

- Branch enumeration returned 201 refs over three non-empty pages (100 + 100 + 1), followed by an empty page. This is a verified ref inventory count only; it is not a scan of branch contents.
- The Render static demo is still connected to the legacy public repository, tracks `main`, and has `autoDeploy=yes` with commit-triggered deployment. The build publishes `demo-site`. The publication freeze is therefore NOT IN PLACE.
- The latest deploy record available remained the API-triggered deployment of commit `1e46a69e2178b284fb51b7e6a0d704dc2237d7d2`.
- PRs #182, #197 and #198 remain draft and unmerged.
- An attempt to acquire a full Git mirror from the available execution environment failed because the environment could not resolve GitHub's host. No complete mirror or Git bundle was acquired.

**Interpretation:** branch count is verified, but branch-content scanning and full reachable-history scanning remain NOT RUN. Do not report the 201 refs as scanned. Tags, PR refs, forks, clones, caches, releases, all historical objects and all artifact surfaces remain to be inventoried and scanned.

**Gate state:** publication freeze = NOT RUN / demonstrably not in place; all-ref content/history scan = NOT RUN; cutover = NO-GO. No source, hosting, visibility, deployment or PR settings were changed by this audit.


## 14. CI and source-review follow-up — 24 December 2026

Exact-head CI was rechecked and both push and PR workflows completed successfully for:
- PR #182, head `65ca519c90def09f430ea2830550d6fdcaf7e484`: runs `51601266912`, `51601271173`.
- PR #197, head `8ebb3d1d78f37516f7d0b9407adbd3a96092a2fe`: runs `51597673059`, `51597681475`.
- PR #198, head `61c612c747f3ae48e9a871d1149399709a2cd934`: runs `51593956195`, `51593962926`.

A narrow source review of the changed files in #197/#198 found no blocking defect within those diffs. The review confirmed the public-demo config guard and synthetic identity config, the removal of the hard-coded source roster from the seed script, and the optional external roster loader's repository-path and record validation. This is not a full security audit or a complete scan of all repository refs, history or artifacts.

Green CI and narrow source review do not authorise merge or deployment. All PRs remain draft/unmerged. Publication freeze and complete all-ref history scan remain outstanding; cutover stays NO-GO.


## 15. Publication-freeze implementation checklist — verified configuration

The current configuration was re-read from the live Render service and the `main` branch Pages workflow. This section records the exact freeze targets; it does **not** change them.

### Render
- Service: `nirmman-aura-hsms-demo` (`srv-dcku2cugekts73bkuor0`).
- Repository: `https://github.com/sanjaykhatri263-cloud/nirmman-aura-hsms`.
- Branch: `main`.
- Current setting: `autoDeploy=yes`, trigger `commit`.
- Build: `node --disable-warning=ExperimentalWarning scripts/build-demo.js demo-site`.
- Publish directory: `demo-site`.
- Required freeze: owner-approved change of auto-deploy to disabled, followed by a fresh service read proving the setting is disabled. Also inspect deployment history after the change to ensure no new deploy occurred unexpectedly.

### GitHub Pages
- Workflow: `.github/workflows/demo-pages.yml` on `main`.
- Triggers: push to `main` and `workflow_dispatch`.
- Deploy job uses environment `github-pages`, with `pages: write` and `id-token: write`.
- Required freeze: prevent both automatic and manual publication while legacy-main changes are being reviewed. An environment approval gate with an authorised reviewer, or a controlled workflow disablement, must be configured and verified. A push-only block is insufficient while `workflow_dispatch` remains enabled.
- Verify the workflow is blocked/approval-gated, inspect recent and in-progress runs, and record the exact settings and timestamps.

### Release control
- Do not merge PRs #197, #198 or #182 to legacy `main` until both freeze checks are evidenced.
- Preserve the currently served demo and artifact evidence before changing either host.
- No setting change has been made in this audit. Founder approval is still required for the coordinated freeze.
