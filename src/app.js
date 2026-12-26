import { chmodSync, mkdirSync } from 'node:fs';
import { SESSION_COOKIE, loadSession } from './auth.js';
import { requireMasterKey, subkeys } from './config.js';
import { keyFingerprint, safeEqual } from './crypto.js';
import { getMeta, migrate, openDatabase, setMeta } from './db.js';
import { html } from './html.js';
import { HttpError, Router, clearCookie, parseCookies, parseForm, securityHeaders, serveStatic, sendText } from './http.js';
import { createNotifier } from './notify.js';
import { adminRoutes } from './pages/admin.js';
import { adminDocsRoutes } from './pages/admin-docs.js';
import { adminDataImportRoutes } from './data-imports.js';
import { adminAssuranceRoutes } from './assurance.js';
import { adminMoneyRoutes } from './pages/admin-money.js';
import { adminOperationsRoutes } from './pages/admin-operations.js';
import { adminIntelligenceRoutes } from './intelligence.js';
import { digitalTwinRoutes } from './digital-twin.js';
import { guidedOperationsRoutes } from './guided-operations.js';
import { adminBankReconciliationRoutes } from './bank-reconciliation.js';
import { procurementRoutes } from './procurement.js';
import { procurementAssuranceRoutes } from './procurement-assurance.js';
import { decisionDossierRoutes } from './decision-dossiers.js';
import { decisionScenarioStudioRoutes } from './decision-scenario-studio.js';
import { lifecycleAssuranceRoutes } from './lifecycle-assurance.js';
import { outcomeAssuranceRoutes } from './outcome-assurance.js';
import { adminControlRoomRoutes } from './control-room.js';
import { migrationRoutes } from './migration.js';
import { contractRoutes } from './contracts.js';
import { poFulfilmentRoutes } from './po-fulfilment.js';
import { governanceRoutes } from './governance.js';
import { financialCloseRoutes } from './financial-close.js';
import { assetLifecycleRoutes } from './asset-lifecycle.js';
import { inventoryRoutes } from './inventory.js';
import { assetCostReliabilityRoutes } from './asset-cost-reliability.js';
import { vendorIntelligenceRoutes } from './vendor-intelligence.js';
import { financeAssuranceRoutes } from './finance-assurance.js';
import { societyBrainRoutes } from './society-brain.js';
import { scenarioLabRoutes } from './scenario-lab.js';
import { serviceExperienceRoutes } from './service-experience.js';
import { resolutionExecutionRoutes } from './resolution-execution.js';
import { projectLifecycleRoutes } from './project-lifecycle.js';
import { committeeBriefingRoutes } from './committee-briefing.js';
import { committeeAccountabilityRoutes } from './committee-accountability.js';
import { committeeDirectoryRoutes } from './committee-directory.js';
import { committeeIdentityRoutes } from './committee-identity.js';
import { committeeOnboardingRoutes } from './committee-onboarding.js';
import { committeeCompanionRoutes } from './committee-companion.js';
import { bylawNavigatorRoutes } from './bylaw-navigator.js';
import { statutoryLibraryRoutes } from './statutory-library.js';
import { committeeMentorRoutes } from './committee-mentor.js';
import { guidancePreferenceRoutes } from './guidance-preferences.js';
import { facilitiesReliabilityRoutes } from './facilities-reliability.js';
import { utilityCostIntelligenceRoutes } from './utility-cost-intelligence.js';
import { utilityRegisterRoutes } from './utility-register.js';
import { utilityReconciliationRoutes } from './utility-reconciliation.js';
import { utilityInvoiceRoutes } from './utility-invoice-assurance.js';
import { dataTrustRoutes } from './data-trust.js';
import { ownershipRoutes } from './ownership.js';
import { memberLedgerRoutes } from './member-ledger.js';
import { openingBalanceControlRoutes } from './opening-balance-control.js';
import { memberLedgerStatementRoutes } from './member-ledger-statements.js';
import { receiptControlRoutes } from './receipt-control.js';
import { cashReceiptRoutes } from './cash-receipt-intelligence.js';
import { gateRoutes } from './gate.js';
import { meetingDecisionReadinessRoutes } from './meeting-decision-readiness.js';
import { FLASH_COOKIE, UserError, decodeFlash, flashRedirect, render } from './pages/common.js';
import { memberRoutes } from './pages/member.js';
import { publicRoutes } from './pages/public.js';

/**
 * Connects the database, keys, notifier and routes, and turns each request into a response.
 * The rules that apply to every route live here, so no page can skip them:
 *   - routes that are not marked public need a signed-in user, checked before the body is read;
 *   - every POST must come from this site (Origin matches Host);
 *   - signed-in users' forms must carry the session's CSRF token;
 *   - failed forms go back to their page with a message, and errors share one page layout.
 */

const TITLES = {
  400: 'Check the details',
  403: 'Not allowed',
  404: 'Page not found',
  405: 'Not allowed',
  413: 'That upload is too large',
  415: 'That form type is not accepted',
  429: 'Please wait',
};
const SERVER_ERROR = 'Something went wrong on our side. Check the page before trying again, because the change may or may not have been saved.';

/**
 * @param {ReturnType<import('./config.js').loadConfig>} config
 * @param {{ notifier?: object }} [options] a notifier to use instead of the configured one (tests)
 */
export function createApp(config, { notifier: notifierOverride } = {}) {
  const masterKey = requireMasterKey(config);
  const keys = subkeys(masterKey);
  mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  mkdirSync(config.vaultDir, { recursive: true, mode: 0o700 });
  mkdirSync(config.backupDir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(config.dataDir, 0o700);
  } catch {
    // A mounted volume may not allow changing its mode. The folder is still private to the service.
  }

  const db = openDatabase(config.dbPath);
  try {
    migrate(db);
    try {
      chmodSync(config.dbPath, 0o600);
    } catch {
      // The data folder is already private to the service, so a failed chmod is not fatal.
    }
    assertKeyMatches(db, masterKey);
  } catch (err) {
    db.close();
    throw err;
  }

  const notifier = notifierOverride ?? createNotifier({ db, ...config.notify, logger: console });
  const c = {
    config,
    db,
    society: config.society,
    rules: config.rules,
    keys,
    vault: { dir: config.vaultDir, key: keys.vault },
    notifier,
  };

  const router = new Router();
  publicRoutes(router);
  memberRoutes(router);
  adminRoutes(router);
  adminMoneyRoutes(router);
  adminDocsRoutes(router);
  adminDataImportRoutes(router);
  adminAssuranceRoutes(router);
  adminOperationsRoutes(router);
  adminIntelligenceRoutes(router);
  digitalTwinRoutes(router);
  guidedOperationsRoutes(router);
  adminBankReconciliationRoutes(router);
  procurementRoutes(router);
  procurementAssuranceRoutes(router);
  decisionDossierRoutes(router);
  decisionScenarioStudioRoutes(router);
  lifecycleAssuranceRoutes(router);
  outcomeAssuranceRoutes(router);
  adminControlRoomRoutes(router);
  migrationRoutes(router);
  contractRoutes(router);
  poFulfilmentRoutes(router);
  governanceRoutes(router);
  financialCloseRoutes(router);
  assetLifecycleRoutes(router);
  inventoryRoutes(router);
  assetCostReliabilityRoutes(router);
  vendorIntelligenceRoutes(router);
  financeAssuranceRoutes(router);
  societyBrainRoutes(router);
  scenarioLabRoutes(router);
  serviceExperienceRoutes(router);
  resolutionExecutionRoutes(router);
  projectLifecycleRoutes(router);
  committeeBriefingRoutes(router);
  committeeAccountabilityRoutes(router);
  committeeDirectoryRoutes(router);
  committeeIdentityRoutes(router);
  committeeOnboardingRoutes(router);
  committeeCompanionRoutes(router);
  bylawNavigatorRoutes(router);
  statutoryLibraryRoutes(router);
  committeeMentorRoutes(router);
  guidancePreferenceRoutes(router);
  facilitiesReliabilityRoutes(router);
  utilityCostIntelligenceRoutes(router);
  utilityRegisterRoutes(router);
  utilityReconciliationRoutes(router);
  utilityInvoiceRoutes(router);
  dataTrustRoutes(router);
  ownershipRoutes(router);
  memberLedgerRoutes(router);
  openingBalanceControlRoutes(router);
  memberLedgerStatementRoutes(router);
  receiptControlRoutes(router);
  cashReceiptRoutes(router);
  gateRoutes(router);
  meetingDecisionReadinessRoutes(router);

  const headers = securityHeaders({ secure: config.cookieSecure });

  async function handler(req, res) {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    const ctx = { req, res, r: null, opts: {} };
    let pathname = '/';
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      pathname = url.pathname;

      if (pathname === '/service-worker.js') {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          throw new HttpError(405, 'That action is not allowed on this address.');
        }
        await serveStatic(res, config.publicDir, '/static/service-worker.js', { 'Service-Worker-Allowed': '/' });
        return;
      }

      if (pathname === '/manifest.webmanifest') {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          throw new HttpError(405, 'That action is not allowed on this address.');
        }
        await serveStatic(res, config.publicDir, '/static/manifest.webmanifest');
        return;
      }

      if (pathname.startsWith('/static/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          throw new HttpError(405, 'That action is not allowed on this address.');
        }
        await serveStatic(res, config.publicDir, pathname);
        return;
      }

      const method = req.method === 'HEAD' ? 'GET' : req.method;
      const found = router.match(method, pathname);
      if (!found.handler) {
        throw found.pathMatched
          ? new HttpError(405, 'That action is not allowed on this address.')
          : new HttpError(404, 'We could not find that page.');
      }
      ctx.opts = found.opts;

      const cookies = parseCookies(req.headers.cookie);
      const session = loadSession(db, cookies[SESSION_COOKIE], Date.now());
      const r = {
        req,
        res,
        url,
        params: found.params,
        cookies,
        c,
        fields: Object.create(null),
        files: Object.create(null),
        user: session?.user ?? null,
        csrf: session?.csrf ?? null,
        flash: null,
      };
      ctx.r = r;

      const isPublic = Boolean(found.opts.public);
      if (!isPublic && !r.user) {
        // Checked before the body is read, so an anonymous visitor cannot send uploads.
        flashRedirect(r, '/login', 'info', 'Please sign in to continue.');
        return;
      }

      if (req.method === 'POST') {
        assertSameOrigin(req);
        const form = await parseForm(req);
        r.fields = form.fields;
        r.files = form.files;
        if (!isPublic && !(r.csrf && safeEqual(r.fields._csrf ?? '', r.csrf))) {
          throw new HttpError(403, 'This form has expired. Reload the page and try again.');
        }
      } else if (cookies[FLASH_COOKIE]) {
        r.flash = decodeFlash(cookies[FLASH_COOKIE]);
        clearCookie(res, FLASH_COOKIE, { secure: config.cookieSecure });
      }

      await found.handler(r);
      if (!res.writableEnded) throw new Error(`${method} ${pathname} finished without a response`);
    } catch (err) {
      try {
        fail(err, ctx, pathname);
      } catch (inner) {
        console.error(`Error handler failed: ${config.production ? inner.message : inner.stack}`);
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        if (!res.writableEnded) res.end('Something went wrong on our side.');
      }
    }
  }

  function fail(err, ctx, pathname) {
    const { req, res, r, opts } = ctx;
    if (res.writableEnded) return;
    if (res.headersSent) {
      res.end();
      return;
    }
    if (err instanceof UserError && r && req.method === 'POST' && opts.back) {
      const location = typeof opts.back === 'function' ? opts.back(r.params) : opts.back;
      flashRedirect(r, location, 'error', err.message);
      return;
    }
    if (err instanceof HttpError && err.status === 401 && r) {
      flashRedirect(r, '/login', 'info', 'Please sign in to continue.');
      return;
    }
    if (err instanceof HttpError) {
      sendError(ctx, err.status, err.message);
      return;
    }
    if (err instanceof UserError) {
      sendError(ctx, 400, err.message);
      return;
    }
    // Log the method and path only. Form values and tokens are never logged.
    console.error(`${req.method} ${pathname}: ${config.production ? err.message : err.stack}`);
    sendError(ctx, 500, SERVER_ERROR);
  }

  function sendError(ctx, status, message) {
    const { res, r } = ctx;
    const title = TITLES[status] ?? 'Something went wrong';
    if (r) {
      render(r, {
        title,
        status,
        body: html`<section class="narrow">
          <h1>${title}</h1>
          <p>${message}</p>
          <p><a href="/">Go to the start page</a></p>
        </section>`,
      });
      return;
    }
    sendText(res, status, `${title}. ${message}`);
  }

  return {
    handler,
    c,
    router,
    close() {
      db.close();
    },
  };
}

/** A form posted from another website is refused. Browsers send Origin on every POST. */
function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (origin === undefined) return;
  let host = '';
  try {
    host = new URL(origin).host;
  } catch {
    host = '';
  }
  if (!host || host !== req.headers.host) {
    throw new HttpError(403, 'This form was sent from another website, so it was refused.');
  }
}

/**
 * The fingerprint is stored on first start. A different master key would make every encrypted
 * file unreadable, so the server refuses to start with it.
 */
function assertKeyMatches(db, masterKey) {
  const fingerprint = keyFingerprint(masterKey);
  const stored = getMeta(db, 'key_fingerprint');
  if (stored === null || stored === undefined) {
    setMeta(db, 'key_fingerprint', fingerprint);
    return;
  }
  if (!safeEqual(stored, fingerprint)) {
    throw new Error(
      'HSMS_MASTER_KEY does not match the key this database was created with. Start the server with the original key, or restore the matching backup.',
    );
  }
}
