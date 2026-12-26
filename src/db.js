import { DatabaseSync } from 'node:sqlite';

/**
 * SQLite access layer. node:sqlite is synchronous, which keeps money and ledger code simple
 * and free of interleaving. Every multi-row change runs inside transaction().
 */

export const SCHEMA_VERSION = 49;

/** Transaction nesting depth per open database. */
const txDepth = new WeakMap();

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS flats (
  id INTEGER PRIMARY KEY,
  wing TEXT NOT NULL,
  number TEXT NOT NULL,
  floor INTEGER,
  carpet_sqft REAL NOT NULL DEFAULT 0,
  occupancy TEXT NOT NULL DEFAULT 'OWNER_OCCUPIED' CHECK (occupancy IN ('OWNER_OCCUPIED','RENTED','VACANT')),
  share_from INTEGER,
  share_to INTEGER,
  share_cert_no TEXT,
  nominee_name TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (wing, number)
);

CREATE TABLE IF NOT EXISTS flat_ownership (
  id INTEGER PRIMARY KEY,
  flat_id INTEGER NOT NULL REFERENCES flats(id),
  owner_name TEXT NOT NULL,
  relation TEXT NOT NULL CHECK (relation IN ('OWNER','CO_OWNER','OTHER')),
  ownership_share_percent REAL CHECK (ownership_share_percent IS NULL OR (ownership_share_percent > 0 AND ownership_share_percent <= 100)),
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  evidence_reference TEXT,
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (verification_status IN ('UNVERIFIED','VERIFIED','REJECTED')),
  verification_note TEXT,
  verified_by INTEGER REFERENCES users(id),
  verified_at TEXT,
  notes TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE INDEX IF NOT EXISTS flat_ownership_flat_idx ON flat_ownership (flat_id, effective_from DESC);
CREATE INDEX IF NOT EXISTS flat_ownership_status_idx ON flat_ownership (verification_status, effective_to);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT UNIQUE,
  email TEXT UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('CHAIRMAN','SECRETARY','TREASURER','AUDITOR','MEMBER')),
  relation TEXT CHECK (relation IN ('OWNER','CO_OWNER','TENANT','FAMILY')),
  flat_id INTEGER REFERENCES flats(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS otp_identifier_idx ON otp_challenges (identifier, created_at);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  csrf TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS charge_rates (
  code TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  label TEXT NOT NULL,
  basis TEXT NOT NULL CHECK (basis IN ('FLAT','SQFT')),
  rate_paise INTEGER NOT NULL,
  gst_applicable INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (code, effective_from)
);

CREATE TABLE IF NOT EXISTS bills (
  id INTEGER PRIMARY KEY,
  bill_no TEXT UNIQUE NOT NULL,
  flat_id INTEGER NOT NULL REFERENCES flats(id),
  period TEXT NOT NULL,
  issued_on TEXT NOT NULL,
  due_on TEXT NOT NULL,
  charges_paise INTEGER NOT NULL,
  gst_paise INTEGER NOT NULL DEFAULT 0,
  interest_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL,
  paid_paise INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','PARTIAL','PAID','VOID')),
  created_at TEXT NOT NULL,
  UNIQUE (flat_id, period)
);

CREATE TABLE IF NOT EXISTS bill_lines (
  id INTEGER PRIMARY KEY,
  bill_id INTEGER NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('CHARGE','GST_CGST','GST_SGST','INTEREST','ADJUSTMENT'))
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  receipt_no TEXT UNIQUE NOT NULL,
  flat_id INTEGER NOT NULL REFERENCES flats(id),
  amount_paise INTEGER NOT NULL,
  unallocated_paise INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('UPI','NEFT','RTGS','IMPS','CHEQUE','CASH','DD','OTHER')),
  reference TEXT,
  received_on TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'MAINTENANCE' CHECK (purpose IN ('MAINTENANCE','DEPOSIT','OTHER')),
  status TEXT NOT NULL DEFAULT 'CLEARED' CHECK (status IN ('CLEARED','BOUNCED')),
  recorded_by INTEGER REFERENCES users(id),
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allocations (
  id INTEGER PRIMARY KEY,
  payment_id INTEGER NOT NULL REFERENCES payments(id),
  bill_id INTEGER NOT NULL REFERENCES bills(id),
  amount_paise INTEGER NOT NULL,
  allocated_on TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interest_postings (
  id INTEGER PRIMARY KEY,
  source_bill_id INTEGER NOT NULL REFERENCES bills(id),
  target_bill_id INTEGER NOT NULL REFERENCES bills(id),
  from_on TEXT NOT NULL,
  through_on TEXT NOT NULL,
  amount_paise INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS deposits (
  id INTEGER PRIMARY KEY,
  flat_id INTEGER NOT NULL REFERENCES flats(id),
  kind TEXT NOT NULL CHECK (kind IN ('MAINTENANCE_DEPOSIT','CORPUS_FUND','ENTRANCE_FEE','SECURITY_DEPOSIT','OTHER')),
  amount_paise INTEGER NOT NULL,
  received_on TEXT NOT NULL,
  payment_id INTEGER REFERENCES payments(id),
  status TEXT NOT NULL DEFAULT 'HELD' CHECK (status IN ('HELD','REFUND_PENDING','REFUNDED','ADJUSTED')),
  refunded_on TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS opening_balance_records (
  id INTEGER PRIMARY KEY,
  flat_id INTEGER NOT NULL REFERENCES flats(id),
  balance_type TEXT NOT NULL CHECK (balance_type IN ('RECEIVABLE','ADVANCE','DEPOSIT_LIABILITY','CREDIT')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  as_of_date TEXT NOT NULL,
  evidence_reference TEXT NOT NULL CHECK (length(trim(evidence_reference)) >= 5),
  note TEXT NOT NULL CHECK (length(trim(note)) >= 10),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  review_note TEXT,
  CHECK ((status = 'PENDING' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR
         (status IN ('APPROVED','REJECTED') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS opening_balance_flat_idx ON opening_balance_records(flat_id,as_of_date);
CREATE INDEX IF NOT EXISTS opening_balance_review_idx ON opening_balance_records(status,as_of_date);
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('INTEREST_WAIVER','DEPOSIT_REFUND','BILL_VOID','PAYMENT_REVERSAL','VOUCHER_PAYMENT')),
  ref_id INTEGER NOT NULL,
  amount_paise INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  maker_id INTEGER NOT NULL REFERENCES users(id),
  checker_id INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  created_at TEXT NOT NULL,
  decided_at TEXT
);

CREATE TABLE IF NOT EXISTS bank_statement_batches (
  id INTEGER PRIMARY KEY,
  account_label TEXT NOT NULL,
  filename TEXT NOT NULL,
  sha256 TEXT NOT NULL UNIQUE,
  row_count INTEGER NOT NULL,
  inserted_count INTEGER NOT NULL,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  imported_by INTEGER NOT NULL REFERENCES users(id),
  imported_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bank_statement_lines (
  id INTEGER PRIMARY KEY,
  batch_id INTEGER NOT NULL REFERENCES bank_statement_batches(id),
  account_label TEXT NOT NULL,
  transaction_on TEXT NOT NULL,
  description TEXT NOT NULL,
  reference TEXT,
  debit_paise INTEGER NOT NULL DEFAULT 0 CHECK (debit_paise >= 0),
  credit_paise INTEGER NOT NULL DEFAULT 0 CHECK (credit_paise >= 0),
  fingerprint TEXT NOT NULL UNIQUE,
  match_type TEXT CHECK (match_type IN ('PAYMENT','VOUCHER')),
  match_id INTEGER,
  matched_by INTEGER REFERENCES users(id),
  matched_at TEXT,
  created_at TEXT NOT NULL,
  CHECK ((debit_paise > 0 AND credit_paise = 0) OR (credit_paise > 0 AND debit_paise = 0)),
  CHECK ((match_type IS NULL AND match_id IS NULL) OR (match_type IS NOT NULL AND match_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS bank_statement_lines_unmatched_idx ON bank_statement_lines (match_type, transaction_on);
CREATE UNIQUE INDEX IF NOT EXISTS bank_statement_payment_match_idx ON bank_statement_lines (match_id) WHERE match_type = 'PAYMENT';
CREATE UNIQUE INDEX IF NOT EXISTS bank_statement_voucher_match_idx ON bank_statement_lines (match_id) WHERE match_type = 'VOUCHER';

CREATE TABLE IF NOT EXISTS bank_statement_periods (
  id INTEGER PRIMARY KEY,
  account_label TEXT NOT NULL,
  from_on TEXT NOT NULL,
  to_on TEXT NOT NULL,
  opening_paise INTEGER NOT NULL CHECK (opening_paise >= 0),
  closing_paise INTEGER NOT NULL CHECK (closing_paise >= 0),
  evidence_reference TEXT NOT NULL CHECK (length(trim(evidence_reference)) >= 5),
  note TEXT NOT NULL CHECK (length(trim(note)) >= 10),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  review_note TEXT,
  UNIQUE(account_label,from_on,to_on),
  CHECK(to_on >= from_on),
  CHECK((reviewed_by IS NULL AND reviewed_at IS NULL) OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS bank_statement_periods_account_dates_idx ON bank_statement_periods(account_label,from_on,to_on);
CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY,
  flat_id INTEGER REFERENCES flats(id),
  scope TEXT NOT NULL DEFAULT 'FLAT' CHECK (scope IN ('FLAT','SOCIETY')),
  doc_type TEXT NOT NULL,
  title TEXT NOT NULL,
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'UPLOADED' CHECK (status IN ('UPLOADED','VERIFIED','REJECTED')),
  current_version INTEGER NOT NULL DEFAULT 1,
  expiry_date TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  reviewer_note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS document_versions (
  id INTEGER PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES documents(id),
  version INTEGER NOT NULL,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  vault_name TEXT NOT NULL,
  extraction_status TEXT NOT NULL,
  extraction_json TEXT,
  confirmed_json TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (document_id, version)
);

CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL','OWNERS','COMMITTEE')),
  published_by INTEGER REFERENCES users(id),
  published_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notice_acknowledgements (
  id INTEGER PRIMARY KEY,
  notice_id INTEGER NOT NULL REFERENCES notices(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  acknowledged_at TEXT NOT NULL,
  UNIQUE (notice_id, user_id)
);
CREATE INDEX IF NOT EXISTS notice_acknowledgements_user_idx ON notice_acknowledgements(user_id, acknowledged_at DESC);
CREATE INDEX IF NOT EXISTS notice_acknowledgements_notice_idx ON notice_acknowledgements(notice_id, acknowledged_at DESC);

CREATE TABLE IF NOT EXISTS compliance_items (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL,
  fy TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  due_on TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DONE','NOT_APPLICABLE')),
  done_on TEXT,
  evidence TEXT,
  source TEXT,
  UNIQUE (code, fy)
);

CREATE TABLE IF NOT EXISTS member_requests (
  id INTEGER PRIMARY KEY,
  flat_id INTEGER REFERENCES flats(id),
  user_id INTEGER REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('CORRECTION','ERASURE','GRIEVANCE','MAINTENANCE')),
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DONE')),
  assignee_user_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS member_request_feedback (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL UNIQUE REFERENCES member_requests(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS member_request_feedback_user_idx ON member_request_feedback(user_id, created_at);

CREATE TABLE IF NOT EXISTS vouchers (
  id INTEGER PRIMARY KEY,
  voucher_no TEXT UNIQUE NOT NULL,
  vendor_name TEXT NOT NULL,
  payee_type TEXT NOT NULL CHECK (payee_type IN ('INDIVIDUAL_HUF','OTHER')),
  tds_section TEXT,
  gross_paise INTEGER NOT NULL,
  tds_paise INTEGER NOT NULL DEFAULT 0,
  net_paise INTEGER NOT NULL,
  description TEXT NOT NULL,
  invoice_no TEXT,
  paid_on TEXT NOT NULL,
  mode TEXT NOT NULL,
  expense_category TEXT NOT NULL DEFAULT 'OTHER',
  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING_APPROVAL','APPROVED','REJECTED')),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_accounts (
  account_code TEXT PRIMARY KEY CHECK (account_code GLOB '[A-Z]*' AND length(account_code) BETWEEN 2 AND 32),
  account_name TEXT NOT NULL CHECK (length(trim(account_name)) BETWEEN 2 AND 120),
  account_type TEXT NOT NULL CHECK (account_type IN ('ASSET','LIABILITY','EQUITY','INCOME','EXPENSE')),
  parent_code TEXT REFERENCES ledger_accounts(account_code),
  is_control INTEGER NOT NULL DEFAULT 0 CHECK (is_control IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_accounts_type_idx ON ledger_accounts(account_type,active,account_code);
CREATE TRIGGER IF NOT EXISTS ledger_account_code_immutable BEFORE UPDATE OF account_code ON ledger_accounts
WHEN NEW.account_code<>OLD.account_code BEGIN SELECT RAISE(ABORT,'account codes are immutable'); END;
CREATE TRIGGER IF NOT EXISTS ledger_account_type_immutable BEFORE UPDATE OF account_type ON ledger_accounts
WHEN EXISTS (SELECT 1 FROM journal_lines WHERE account_code=OLD.account_code)
BEGIN SELECT RAISE(ABORT,'account type cannot change after journal use'); END;
CREATE TRIGGER IF NOT EXISTS ledger_account_no_delete BEFORE DELETE ON ledger_accounts
BEGIN SELECT RAISE(ABORT,'ledger accounts cannot be deleted; deactivate them instead'); END;
CREATE TABLE IF NOT EXISTS accounting_periods (
  id INTEGER PRIMARY KEY,
  period_key TEXT NOT NULL UNIQUE,
  start_on TEXT NOT NULL,
  end_on TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','LOCKED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  locked_by INTEGER REFERENCES users(id),
  locked_at TEXT,
  lock_note TEXT,
  CHECK (end_on >= start_on),
  CHECK ((status='OPEN' AND locked_by IS NULL AND locked_at IS NULL) OR (status='LOCKED' AND locked_by IS NOT NULL AND locked_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS accounting_periods_dates_idx ON accounting_periods(start_on,end_on,status);
CREATE TRIGGER IF NOT EXISTS accounting_period_no_overlap BEFORE INSERT ON accounting_periods BEGIN
  SELECT CASE WHEN EXISTS (SELECT 1 FROM accounting_periods p WHERE NEW.start_on<=p.end_on AND NEW.end_on>=p.start_on)
    THEN RAISE(ABORT,'accounting periods must not overlap') END;
END;
CREATE TABLE IF NOT EXISTS journal_entries (
  id INTEGER PRIMARY KEY,
  journal_no TEXT NOT NULL UNIQUE,
  period_id INTEGER NOT NULL REFERENCES accounting_periods(id),
  entry_date TEXT NOT NULL,
  description TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED')),
  reversal_of_id INTEGER UNIQUE REFERENCES journal_entries(id),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  posted_by INTEGER REFERENCES users(id),
  posted_at TEXT,
  UNIQUE(source_type,source_ref),
  CHECK ((status='DRAFT' AND posted_by IS NULL AND posted_at IS NULL) OR (status='POSTED' AND posted_by IS NOT NULL AND posted_at IS NOT NULL AND posted_by <> created_by))
);
CREATE INDEX IF NOT EXISTS journal_entries_period_idx ON journal_entries(period_id,entry_date,status);
CREATE INDEX IF NOT EXISTS journal_entries_source_idx ON journal_entries(source_type,source_ref);
CREATE TABLE IF NOT EXISTS journal_lines (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES journal_entries(id),
  line_no INTEGER NOT NULL,
  account_code TEXT NOT NULL REFERENCES ledger_accounts(account_code),
  side TEXT NOT NULL CHECK (side IN ('DEBIT','CREDIT')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  memo TEXT NOT NULL DEFAULT '',
  UNIQUE(entry_id,line_no),
  UNIQUE(entry_id,account_code)
);
CREATE INDEX IF NOT EXISTS journal_lines_account_idx ON journal_lines(account_code,entry_id);
CREATE TRIGGER IF NOT EXISTS journal_entry_insert_draft_only BEFORE INSERT ON journal_entries WHEN NEW.status<>'DRAFT' BEGIN
  SELECT RAISE(ABORT,'journal entries must be created as drafts');
END;
CREATE TRIGGER IF NOT EXISTS journal_entry_reversal_source_guard BEFORE INSERT ON journal_entries BEGIN
  SELECT CASE WHEN NEW.source_type='JOURNAL_REVERSAL' AND (NEW.reversal_of_id IS NULL OR NOT EXISTS (SELECT 1 FROM journal_entries original WHERE original.id=NEW.reversal_of_id AND original.status='POSTED' AND original.journal_no=NEW.source_ref)) THEN RAISE(ABORT,'reversal source must identify its posted original journal') END;
  SELECT CASE WHEN NEW.source_type<>'JOURNAL_REVERSAL' AND NEW.reversal_of_id IS NOT NULL THEN RAISE(ABORT,'only reversal journals may reference an original journal') END;
END;
CREATE TRIGGER IF NOT EXISTS journal_entry_period_guard BEFORE INSERT ON journal_entries BEGIN
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM accounting_periods p WHERE p.id=NEW.period_id AND p.status='OPEN' AND NEW.entry_date>=p.start_on AND NEW.entry_date<=p.end_on)
    THEN RAISE(ABORT,'journal date is outside an open accounting period') END;
END;
CREATE TRIGGER IF NOT EXISTS journal_line_draft_insert_guard BEFORE INSERT ON journal_lines BEGIN
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.id=NEW.entry_id AND e.status='DRAFT')
    THEN RAISE(ABORT,'journal lines can only be added to a draft') END;
END;
CREATE TRIGGER IF NOT EXISTS journal_post_balance_guard BEFORE UPDATE OF status ON journal_entries WHEN OLD.status='DRAFT' AND NEW.status='POSTED' BEGIN
  SELECT CASE WHEN (SELECT COUNT(*) FROM journal_lines WHERE entry_id=OLD.id)<2 THEN RAISE(ABORT,'posted journal requires at least two lines') END;
  SELECT CASE WHEN (SELECT COALESCE(SUM(amount_paise),0) FROM journal_lines WHERE entry_id=OLD.id AND side='DEBIT')<>(SELECT COALESCE(SUM(amount_paise),0) FROM journal_lines WHERE entry_id=OLD.id AND side='CREDIT') THEN RAISE(ABORT,'journal debits and credits must balance') END;
  SELECT CASE WHEN OLD.reversal_of_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM journal_lines original
      WHERE original.entry_id=OLD.reversal_of_id
        AND NOT EXISTS (SELECT 1 FROM journal_lines reversal WHERE reversal.entry_id=OLD.id
          AND reversal.account_code=original.account_code
          AND reversal.side<>original.side
          AND reversal.amount_paise=original.amount_paise))
    OR EXISTS (SELECT 1 FROM journal_lines reversal
      WHERE reversal.entry_id=OLD.id
        AND NOT EXISTS (SELECT 1 FROM journal_lines original WHERE original.entry_id=OLD.reversal_of_id
          AND original.account_code=reversal.account_code
          AND original.side<>reversal.side
          AND original.amount_paise=reversal.amount_paise))
  ) THEN RAISE(ABORT,'reversal journal must exactly invert the original') END;
  SELECT CASE WHEN NEW.posted_by=OLD.created_by THEN RAISE(ABORT,'journal maker cannot post own entry') END;
  SELECT CASE WHEN EXISTS (SELECT 1 FROM journal_lines l JOIN ledger_accounts a ON a.account_code=l.account_code WHERE l.entry_id=OLD.id AND a.active<>1) THEN RAISE(ABORT,'posted journal requires active ledger accounts') END;
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM accounting_periods p WHERE p.id=OLD.period_id AND p.status='OPEN' AND OLD.entry_date BETWEEN p.start_on AND p.end_on) THEN RAISE(ABORT,'accounting period is locked') END;
END;
CREATE TRIGGER IF NOT EXISTS journal_entry_fields_immutable
BEFORE UPDATE ON journal_entries
WHEN NEW.journal_no<>OLD.journal_no OR NEW.period_id<>OLD.period_id OR NEW.entry_date<>OLD.entry_date
  OR NEW.description<>OLD.description OR NEW.source_type<>OLD.source_type OR NEW.source_ref<>OLD.source_ref
  OR NEW.reversal_of_id IS NOT OLD.reversal_of_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at
BEGIN SELECT RAISE(ABORT,'journal entry fields are immutable; create a new draft'); END;
CREATE TRIGGER IF NOT EXISTS journal_posted_entry_no_update BEFORE UPDATE ON journal_entries WHEN OLD.status='POSTED' BEGIN
  SELECT RAISE(ABORT,'posted journal entries are immutable; create a reversal');
END;
CREATE TRIGGER IF NOT EXISTS journal_entry_no_delete BEFORE DELETE ON journal_entries BEGIN
  SELECT RAISE(ABORT,'journal entries cannot be deleted');
END;
CREATE TRIGGER IF NOT EXISTS journal_posted_line_no_update BEFORE UPDATE ON journal_lines
WHEN EXISTS (SELECT 1 FROM journal_entries e WHERE e.id=OLD.entry_id AND e.status='POSTED')
  OR NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.id=NEW.entry_id AND e.status='DRAFT')
BEGIN
  SELECT RAISE(ABORT,'journal lines may only be changed while attached to a draft entry');
END;
CREATE TRIGGER IF NOT EXISTS journal_posted_line_no_delete BEFORE DELETE ON journal_lines WHEN EXISTS (SELECT 1 FROM journal_entries e WHERE e.id=OLD.entry_id AND e.status='POSTED') BEGIN
  SELECT RAISE(ABORT,'posted journal lines are immutable');
END;
CREATE TRIGGER IF NOT EXISTS accounting_period_no_reopen BEFORE UPDATE OF status ON accounting_periods WHEN OLD.status='LOCKED' AND NEW.status<>'LOCKED' BEGIN
  SELECT RAISE(ABORT,'locked accounting periods cannot be reopened');
END;
CREATE TRIGGER IF NOT EXISTS accounting_period_identity_immutable BEFORE UPDATE ON accounting_periods
WHEN NEW.period_key<>OLD.period_key OR NEW.start_on<>OLD.start_on OR NEW.end_on<>OLD.end_on
  OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at
  OR (OLD.status='LOCKED' AND (NEW.status<>OLD.status OR NEW.locked_by IS NOT OLD.locked_by OR NEW.locked_at IS NOT OLD.locked_at OR NEW.lock_note IS NOT OLD.lock_note))
BEGIN SELECT RAISE(ABORT,'accounting period identity and locked close evidence are immutable'); END;
CREATE TRIGGER IF NOT EXISTS accounting_period_lock_draft_guard BEFORE UPDATE OF status ON accounting_periods WHEN OLD.status='OPEN' AND NEW.status='LOCKED' BEGIN
  SELECT CASE WHEN EXISTS (SELECT 1 FROM journal_entries e WHERE e.period_id=OLD.id AND e.status='DRAFT') THEN RAISE(ABORT,'period cannot be locked while draft journals remain') END;
  SELECT CASE WHEN NEW.locked_by=OLD.created_by THEN RAISE(ABORT,'period creator cannot independently lock the period') END;
END;

CREATE TABLE IF NOT EXISTS expense_categories (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expense_budgets (
  id INTEGER PRIMARY KEY,
  financial_year TEXT NOT NULL,
  category TEXT NOT NULL,
  budget_paise INTEGER NOT NULL CHECK (budget_paise >= 0),
  note TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL,
  UNIQUE (financial_year, category)
);
CREATE INDEX IF NOT EXISTS expense_budgets_fy_idx ON expense_budgets (financial_year, category);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  channel TEXT NOT NULL,
  recipient TEXT NOT NULL,
  template TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRY_RUN','SENT','FAILED')),
  error TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vendors (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  location TEXT,
  installed_on TEXT,
  warranty_until TEXT,
  service_interval_months INTEGER,
  next_service_on TEXT,
  vendor_id INTEGER REFERENCES vendors(id),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','UNDER_REPAIR','RETIRED')),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS assets_service_due_idx ON assets (next_service_on, status);

CREATE TABLE IF NOT EXISTS asset_service_events (
  id INTEGER PRIMARY KEY,
  asset_id INTEGER NOT NULL REFERENCES assets(id),
  work_order_id INTEGER REFERENCES work_orders(id),
  service_on TEXT NOT NULL,
  service_type TEXT NOT NULL,
  cost_paise INTEGER NOT NULL DEFAULT 0 CHECK (cost_paise >= 0),
  downtime_hours REAL NOT NULL DEFAULT 0 CHECK (downtime_hours >= 0),
  next_service_on TEXT,
  evidence_reference TEXT NOT NULL CHECK (length(trim(evidence_reference)) > 0),
  notes TEXT,
  recorded_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS asset_service_events_asset_date_idx ON asset_service_events(asset_id,service_on DESC);
CREATE INDEX IF NOT EXISTS asset_service_events_work_order_idx ON asset_service_events(work_order_id);

CREATE TABLE IF NOT EXISTS work_orders (
  id INTEGER PRIMARY KEY,
  asset_id INTEGER REFERENCES assets(id),
  member_request_id INTEGER REFERENCES member_requests(id),
  vendor_id INTEGER REFERENCES vendors(id),
  assignee_user_id INTEGER REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW','MEDIUM','HIGH','URGENT')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','COMPLETED','CANCELLED')),
  estimated_cost_paise INTEGER,
  opened_on TEXT NOT NULL,
  due_on TEXT,
  completed_on TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS work_orders_status_due_idx ON work_orders (status, due_on);

CREATE TABLE IF NOT EXISTS voucher_work_order_links (
  voucher_id INTEGER PRIMARY KEY REFERENCES vouchers(id),
  work_order_id INTEGER NOT NULL REFERENCES work_orders(id),
  linked_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS voucher_work_order_links_work_idx ON voucher_work_order_links(work_order_id, voucher_id);

CREATE TABLE IF NOT EXISTS committee_meetings (
  id INTEGER PRIMARY KEY,
  meeting_type TEXT NOT NULL CHECK (meeting_type IN ('COMMITTEE','AGM','SGM','OTHER')),
  title TEXT NOT NULL,
  meeting_on TEXT NOT NULL,
  minutes TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meeting_agenda_items (
  id INTEGER PRIMARY KEY,
  meeting_id INTEGER NOT NULL REFERENCES committee_meetings(id),
  item_no INTEGER NOT NULL,
  title TEXT NOT NULL,
  presenter TEXT,
  allotted_minutes INTEGER CHECK (allotted_minutes IS NULL OR allotted_minutes BETWEEN 1 AND 600),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','COMPLETED','DEFERRED')),
  discussion_note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE(meeting_id,item_no)
);
CREATE INDEX IF NOT EXISTS meeting_agenda_meeting_idx ON meeting_agenda_items(meeting_id,item_no);

CREATE TABLE IF NOT EXISTS meeting_attendance (
  id INTEGER PRIMARY KEY,
  meeting_id INTEGER NOT NULL REFERENCES committee_meetings(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  attendance_status TEXT NOT NULL CHECK (attendance_status IN ('PRESENT','ONLINE','ABSENT')),
  recorded_by INTEGER NOT NULL REFERENCES users(id),
  recorded_at TEXT NOT NULL,
  UNIQUE(meeting_id,user_id)
);
CREATE INDEX IF NOT EXISTS meeting_attendance_meeting_idx ON meeting_attendance(meeting_id,attendance_status);

CREATE TABLE IF NOT EXISTS meeting_resolutions (
  id INTEGER PRIMARY KEY,
  resolution_no TEXT NOT NULL UNIQUE,
  meeting_id INTEGER NOT NULL REFERENCES committee_meetings(id),
  agenda_item_id INTEGER REFERENCES meeting_agenda_items(id),
  title TEXT NOT NULL,
  motion_text TEXT NOT NULL,
  proposer_user_id INTEGER REFERENCES users(id),
  seconder_user_id INTEGER REFERENCES users(id),
  votes_for INTEGER NOT NULL DEFAULT 0 CHECK (votes_for >= 0),
  votes_against INTEGER NOT NULL DEFAULT 0 CHECK (votes_against >= 0),
  abstentions INTEGER NOT NULL DEFAULT 0 CHECK (abstentions >= 0),
  outcome TEXT NOT NULL CHECK (outcome IN ('PASSED','REJECTED','DEFERRED')),
  evidence_reference TEXT NOT NULL,
  recorded_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS meeting_resolutions_meeting_idx ON meeting_resolutions(meeting_id,created_at);

CREATE TABLE IF NOT EXISTS committee_actions (
  id INTEGER PRIMARY KEY,
  meeting_id INTEGER REFERENCES committee_meetings(id),
  title TEXT NOT NULL,
  details TEXT NOT NULL,
  assigned_to TEXT NOT NULL,
  assignee_user_id INTEGER REFERENCES users(id),
  due_on TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','DONE','CANCELLED')),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_on TEXT
);
CREATE INDEX IF NOT EXISTS committee_actions_status_due_idx ON committee_actions (status, due_on);

CREATE TABLE IF NOT EXISTS audit_observations (
  id INTEGER PRIMARY KEY,
  reference_no TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  finding TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  area TEXT NOT NULL,
  source_reference TEXT,
  financial_year TEXT,
  audit_report_reference TEXT,
  amount_paise INTEGER CHECK (amount_paise IS NULL OR amount_paise >= 0),
  statutory_reference TEXT,
  owner_user_id INTEGER REFERENCES users(id),
  due_on TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','MANAGEMENT_RESPONSE','REMEDIATION','CLOSED','REJECTED')),
  management_response TEXT,
  corrective_action TEXT,
  evidence_reference TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  responded_by INTEGER REFERENCES users(id),
  responded_at TEXT,
  verified_by INTEGER REFERENCES users(id),
  verified_at TEXT,
  closure_note TEXT
);
CREATE INDEX IF NOT EXISTS audit_observations_status_due_idx ON audit_observations (status, due_on);
CREATE INDEX IF NOT EXISTS audit_observations_owner_idx ON audit_observations (owner_user_id, status);

CREATE TABLE IF NOT EXISTS audit_observation_events (
  id INTEGER PRIMARY KEY,
  observation_id INTEGER NOT NULL REFERENCES audit_observations(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('CREATED','MANAGEMENT_RESPONSE_UPDATED','CLOSED_VERIFIED')),
  from_status TEXT,
  to_status TEXT,
  note TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  actor_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_observation_events_history_idx ON audit_observation_events(observation_id, created_at DESC, id DESC);
CREATE TRIGGER IF NOT EXISTS audit_observation_events_no_update BEFORE UPDATE ON audit_observation_events BEGIN SELECT RAISE(ABORT, 'audit observation history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_observation_events_no_delete BEFORE DELETE ON audit_observation_events BEGIN SELECT RAISE(ABORT, 'audit observation history is append-only'); END;

CREATE TABLE IF NOT EXISTS procurement_requests (
  id INTEGER PRIMARY KEY,
  request_no TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  scope TEXT NOT NULL,
  budget_paise INTEGER NOT NULL CHECK (budget_paise > 0),
  required_by TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','AWARDED','CANCELLED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  awarded_quote_id INTEGER,
  resolution_id INTEGER REFERENCES meeting_resolutions(id),
  created_at TEXT NOT NULL,
  awarded_at TEXT
);
CREATE INDEX IF NOT EXISTS procurement_requests_status_idx ON procurement_requests(status, created_at);

CREATE TABLE IF NOT EXISTS procurement_quotes (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES procurement_requests(id),
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  quote_ref TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  tax_paise INTEGER NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  delivery_days INTEGER,
  validity_until TEXT,
  terms TEXT,
  evidence_reference TEXT,
  submitted_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE(request_id, vendor_id),
  UNIQUE(request_id, quote_ref)
);
CREATE INDEX IF NOT EXISTS procurement_quotes_request_idx ON procurement_quotes(request_id, amount_paise);

CREATE TABLE IF NOT EXISTS procurement_declarations (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES procurement_requests(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  has_conflict INTEGER NOT NULL CHECK (has_conflict IN (0,1)),
  declaration_note TEXT NOT NULL,
  declared_at TEXT NOT NULL,
  UNIQUE(request_id, user_id)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id INTEGER PRIMARY KEY,
  po_no TEXT NOT NULL UNIQUE,
  request_id INTEGER NOT NULL UNIQUE REFERENCES procurement_requests(id),
  quote_id INTEGER NOT NULL UNIQUE REFERENCES procurement_quotes(id),
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  approved_amount_paise INTEGER NOT NULL CHECK (approved_amount_paise > 0),
  status TEXT NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED','ACKNOWLEDGED','IN_PROGRESS','COMPLETED','CANCELLED')),
  issued_by INTEGER NOT NULL REFERENCES users(id),
  issued_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS purchase_orders_vendor_idx ON purchase_orders(vendor_id, issued_at);

CREATE TABLE IF NOT EXISTS purchase_order_deliveries (
  id INTEGER PRIMARY KEY,
  delivery_ref TEXT NOT NULL UNIQUE,
  purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders(id),
  delivered_on TEXT NOT NULL,
  received_paise INTEGER NOT NULL CHECK (received_paise > 0),
  accepted_paise INTEGER NOT NULL DEFAULT 0 CHECK (accepted_paise >= 0),
  rejected_paise INTEGER NOT NULL DEFAULT 0 CHECK (rejected_paise >= 0),
  status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','ACCEPTED','PARTIALLY_ACCEPTED','REJECTED')),
  delivery_note TEXT NOT NULL,
  evidence_reference TEXT NOT NULL,
  received_by INTEGER NOT NULL REFERENCES users(id),
  inspected_by INTEGER REFERENCES users(id),
  inspected_at TEXT,
  inspection_note TEXT,
  created_at TEXT NOT NULL,
  CHECK (accepted_paise + rejected_paise <= received_paise)
);
CREATE INDEX IF NOT EXISTS po_deliveries_order_idx ON purchase_order_deliveries(purchase_order_id,delivered_on);

CREATE TABLE IF NOT EXISTS vendor_invoices (
  id INTEGER PRIMARY KEY,
  purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders(id),
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  invoice_ref TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  base_paise INTEGER NOT NULL CHECK (base_paise > 0),
  tax_paise INTEGER NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise > 0),
  evidence_reference TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (status IN ('PENDING_REVIEW','VERIFIED','DISPUTED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  review_note TEXT,
  UNIQUE(vendor_id,invoice_ref)
);
CREATE INDEX IF NOT EXISTS vendor_invoices_po_idx ON vendor_invoices(purchase_order_id,status,invoice_date);

CREATE TABLE IF NOT EXISTS service_contracts (
  id INTEGER PRIMARY KEY,
  contract_no TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  asset_id INTEGER REFERENCES assets(id),
  purchase_order_id INTEGER REFERENCES purchase_orders(id),
  contract_type TEXT NOT NULL CHECK (contract_type IN ('AMC','SECURITY','HOUSEKEEPING','LIFT','FIRE_SAFETY','WATER','STP','ELECTRICAL','OTHER')),
  start_on TEXT NOT NULL,
  end_on TEXT NOT NULL,
  notice_days INTEGER NOT NULL DEFAULT 30 CHECK (notice_days BETWEEN 0 AND 365),
  value_paise INTEGER NOT NULL CHECK (value_paise >= 0),
  payment_frequency TEXT NOT NULL DEFAULT 'ANNUAL' CHECK (payment_frequency IN ('MONTHLY','QUARTERLY','HALF_YEARLY','ANNUAL','MILESTONE','ONE_TIME')),
  renewal_mode TEXT NOT NULL DEFAULT 'MANUAL' CHECK (renewal_mode IN ('MANUAL','AUTO_RENEWAL_REVIEW','NON_RENEWING')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('DRAFT','ACTIVE','EXPIRED','TERMINATED')),
  document_reference TEXT,
  service_scope TEXT NOT NULL,
  performance_terms TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS service_contracts_vendor_idx ON service_contracts(vendor_id,status,end_on);
CREATE INDEX IF NOT EXISTS service_contracts_expiry_idx ON service_contracts(status,end_on);

CREATE TABLE IF NOT EXISTS contract_obligations (
  id INTEGER PRIMARY KEY,
  contract_id INTEGER NOT NULL REFERENCES service_contracts(id),
  title TEXT NOT NULL,
  description TEXT,
  due_on TEXT NOT NULL,
  owner_user_id INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','FULFILLED','WAIVED')),
  evidence_reference TEXT,
  fulfilled_on TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS contract_obligations_due_idx ON contract_obligations(status,due_on);
CREATE INDEX IF NOT EXISTS contract_obligations_contract_idx ON contract_obligations(contract_id,status);

CREATE TABLE IF NOT EXISTS contract_service_visits (
  id INTEGER PRIMARY KEY,
  contract_id INTEGER NOT NULL REFERENCES service_contracts(id),
  obligation_id INTEGER REFERENCES contract_obligations(id),
  service_on TEXT NOT NULL,
  visit_type TEXT NOT NULL CHECK (visit_type IN ('PREVENTIVE','BREAKDOWN','INSPECTION','STATUTORY','OTHER')),
  result TEXT NOT NULL CHECK (result IN ('COMPLETED','PARTIAL','FAILED','RESCHEDULED')),
  engineer_name TEXT,
  work_order_id INTEGER REFERENCES work_orders(id),
  asset_service_event_id INTEGER UNIQUE REFERENCES asset_service_events(id),
  outcome_note TEXT NOT NULL CHECK (length(trim(outcome_note)) >= 10),
  recommendation TEXT,
  evidence_reference TEXT NOT NULL CHECK (length(trim(evidence_reference)) >= 3),
  recorded_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS contract_service_visits_contract_date_idx ON contract_service_visits(contract_id,service_on DESC);
CREATE INDEX IF NOT EXISTS contract_service_visits_obligation_idx ON contract_service_visits(obligation_id,service_on DESC);
CREATE INDEX IF NOT EXISTS contract_service_visits_work_order_idx ON contract_service_visits(work_order_id);

CREATE TABLE IF NOT EXISTS purchase_delivery_inventory_links (
  id INTEGER PRIMARY KEY,
  purchase_order_delivery_id INTEGER NOT NULL REFERENCES purchase_order_deliveries(id),
  item_id INTEGER NOT NULL REFERENCES inventory_items(id),
  movement_id INTEGER NOT NULL UNIQUE REFERENCES inventory_movements(id),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE(purchase_order_delivery_id,item_id)
);
CREATE INDEX IF NOT EXISTS purchase_delivery_inventory_delivery_idx ON purchase_delivery_inventory_links(purchase_order_delivery_id);

CREATE TABLE IF NOT EXISTS vendor_invoice_voucher_links (
  id INTEGER PRIMARY KEY,
  vendor_invoice_id INTEGER NOT NULL REFERENCES vendor_invoices(id),
  voucher_id INTEGER NOT NULL UNIQUE REFERENCES vouchers(id),
  allocated_paise INTEGER NOT NULL CHECK (allocated_paise > 0),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS vendor_invoice_voucher_invoice_idx ON vendor_invoice_voucher_links(vendor_invoice_id,created_at);

CREATE TABLE IF NOT EXISTS migration_batches (
  id INTEGER PRIMARY KEY,
  batch_ref TEXT NOT NULL UNIQUE,
  entity TEXT NOT NULL CHECK (entity IN ('VENDORS','ASSETS','FLATS','MEMBERS')),
  filename TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  preview_json TEXT NOT NULL,
  created_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'PREVIEWED' CHECK (status IN ('PREVIEWED','APPLIED','ROLLED_BACK')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  applied_at TEXT,
  rolled_back_at TEXT
);
CREATE INDEX IF NOT EXISTS migration_batches_status_idx ON migration_batches(status, created_at);

CREATE TABLE IF NOT EXISTS financial_close_periods (
  id INTEGER PRIMARY KEY,
  financial_year TEXT NOT NULL UNIQUE,
  from_on TEXT NOT NULL,
  to_on TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS','READY_FOR_REVIEW','REVIEWED','REOPENED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  snapshot_json TEXT,
  snapshot_hash TEXT,
  snapshot_at TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  review_note TEXT,
  reopen_reason TEXT
);
CREATE INDEX IF NOT EXISTS financial_close_status_idx ON financial_close_periods(status,financial_year);

CREATE TABLE IF NOT EXISTS financial_close_tasks (
  id INTEGER PRIMARY KEY,
  period_id INTEGER NOT NULL REFERENCES financial_close_periods(id),
  task_code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  owner_user_id INTEGER REFERENCES users(id),
  due_on TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','COMPLETED','NOT_APPLICABLE')),
  evidence_reference TEXT,
  completion_note TEXT,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL,
  UNIQUE(period_id,task_code)
);
CREATE INDEX IF NOT EXISTS financial_close_tasks_idx ON financial_close_tasks(period_id,status,due_on);

CREATE TABLE IF NOT EXISTS financial_close_reviews (
  id INTEGER PRIMARY KEY,
  period_id INTEGER NOT NULL REFERENCES financial_close_periods(id),
  snapshot_hash TEXT NOT NULL,
  reviewer_id INTEGER NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (decision IN ('REVIEWED','RETURNED')),
  review_note TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS financial_close_reviews_period_idx ON financial_close_reviews(period_id,created_at);

CREATE TABLE IF NOT EXISTS inventory_items (
  id INTEGER PRIMARY KEY,
  item_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  minimum_stock_milli INTEGER NOT NULL DEFAULT 0 CHECK (minimum_stock_milli >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  notes TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS inventory_items_active_idx ON inventory_items(active,category,name);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES inventory_items(id),
  movement_type TEXT NOT NULL CHECK (movement_type IN ('RECEIVE','ISSUE','ADJUSTMENT')),
  quantity_delta_milli INTEGER NOT NULL CHECK (
    (movement_type='RECEIVE' AND quantity_delta_milli > 0) OR
    (movement_type='ISSUE' AND quantity_delta_milli < 0) OR
    (movement_type='ADJUSTMENT' AND quantity_delta_milli <> 0)
  ),
  movement_reference TEXT NOT NULL,
  evidence_reference TEXT NOT NULL,
  vendor_id INTEGER REFERENCES vendors(id),
  work_order_id INTEGER REFERENCES work_orders(id),
  note TEXT NOT NULL,
  recorded_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS inventory_movements_item_date_idx ON inventory_movements(item_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS inventory_movements_work_order_idx ON inventory_movements(work_order_id);
CREATE UNIQUE INDEX IF NOT EXISTS inventory_movement_reference_item_idx ON inventory_movements(item_id,movement_reference);


CREATE TABLE IF NOT EXISTS utility_meters (
 id INTEGER PRIMARY KEY, meter_code TEXT NOT NULL UNIQUE,
 utility_type TEXT NOT NULL CHECK(utility_type IN ('WATER','ELECTRICITY')),
 unit TEXT NOT NULL CHECK(unit IN ('M3','KWH')), location TEXT NOT NULL,
 serial_number TEXT, installed_on TEXT, status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','INACTIVE')),
 evidence_reference TEXT NOT NULL CHECK(length(trim(evidence_reference))>=3), notes TEXT,
 created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS utility_meters_active_idx ON utility_meters(status,utility_type,meter_code);
CREATE TABLE IF NOT EXISTS utility_records (
 id INTEGER PRIMARY KEY, record_type TEXT NOT NULL CHECK(record_type IN ('TANKER_DELIVERY','METER_READING')),
 utility_type TEXT NOT NULL CHECK(utility_type IN ('WATER','ELECTRICITY')),
 meter_id INTEGER REFERENCES utility_meters(id), record_on TEXT NOT NULL,
 quantity_milli INTEGER NOT NULL CHECK(quantity_milli>0), unit TEXT NOT NULL CHECK(unit IN ('KL','M3','KWH')),
 record_reference TEXT NOT NULL UNIQUE, vendor_id INTEGER REFERENCES vendors(id), voucher_id INTEGER REFERENCES vouchers(id),
 evidence_reference TEXT NOT NULL CHECK(length(trim(evidence_reference))>=3), note TEXT,
 status TEXT NOT NULL DEFAULT 'VALID' CHECK(status IN ('VALID','VOID')), void_reason TEXT,
 voided_by INTEGER REFERENCES users(id), voided_at TEXT, recorded_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
 CHECK((record_type='TANKER_DELIVERY' AND utility_type='WATER' AND meter_id IS NULL AND unit='KL') OR (record_type='METER_READING' AND meter_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS utility_records_date_idx ON utility_records(record_on DESC,status,utility_type);
CREATE INDEX IF NOT EXISTS utility_records_meter_idx ON utility_records(meter_id,record_on DESC,id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS utility_meter_reading_day_idx ON utility_records(meter_id,record_on) WHERE record_type='METER_READING' AND status='VALID';
CREATE TABLE IF NOT EXISTS utility_invoice_lines (
 id INTEGER PRIMARY KEY,
 voucher_id INTEGER NOT NULL REFERENCES vouchers(id),
 utility_type TEXT NOT NULL CHECK(utility_type IN ('WATER','ELECTRICITY')),
 service_from TEXT NOT NULL,
 service_to TEXT NOT NULL,
 meter_id INTEGER REFERENCES utility_meters(id),
 billed_quantity_milli INTEGER NOT NULL CHECK(billed_quantity_milli>0),
 unit TEXT NOT NULL CHECK(unit IN ('KL','M3','KWH')),
 line_reference TEXT NOT NULL,
 evidence_reference TEXT NOT NULL CHECK(length(trim(evidence_reference))>=3),
 note TEXT,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','VERIFIED','REJECTED')),
 created_by INTEGER NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL,
 verified_by INTEGER REFERENCES users(id),
 verified_at TEXT,
 review_note TEXT,
 CHECK(service_to>=service_from),
 CHECK((utility_type='WATER' AND ((meter_id IS NULL AND unit='KL') OR (meter_id IS NOT NULL AND unit='M3'))) OR
       (utility_type='ELECTRICITY' AND meter_id IS NOT NULL AND unit='KWH')),
 UNIQUE(voucher_id,line_reference)
);
CREATE UNIQUE INDEX IF NOT EXISTS utility_invoice_tanker_voucher_idx ON utility_invoice_lines(voucher_id) WHERE meter_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS utility_invoice_meter_voucher_idx ON utility_invoice_lines(voucher_id,meter_id) WHERE meter_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS utility_invoice_status_period_idx ON utility_invoice_lines(status,service_from,service_to);


CREATE TABLE IF NOT EXISTS committee_roster (
  id INTEGER PRIMARY KEY,
  person_name TEXT NOT NULL CHECK (length(trim(person_name)) BETWEEN 2 AND 120),
  office_role TEXT NOT NULL CHECK (office_role IN ('PRESIDENT','SECRETARY','TREASURER','COMMITTEE_MEMBER')),
  membership_kind TEXT NOT NULL CHECK (membership_kind IN ('OFFICE_BEARER','COMMITTEE_MEMBER','ELECTED_MEMBER','COOPTED_MEMBER')),
  term_start TEXT,
  term_end TEXT,
  source_reference TEXT NOT NULL CHECK (length(trim(source_reference)) >= 4),
  note TEXT NOT NULL CHECK (length(trim(note)) >= 8),
  review_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING','VERIFIED','REJECTED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  verified_by INTEGER REFERENCES users(id),
  verified_at TEXT,
  review_note TEXT,
  CHECK ((review_status='PENDING' AND verified_by IS NULL AND verified_at IS NULL) OR
         (review_status IN ('VERIFIED','REJECTED') AND verified_by IS NOT NULL AND verified_at IS NOT NULL)),
  CHECK (verified_by IS NULL OR verified_by <> created_by)
);
CREATE INDEX IF NOT EXISTS committee_roster_term_idx ON committee_roster(review_status,term_start,term_end);
CREATE INDEX IF NOT EXISTS committee_roster_name_idx ON committee_roster(person_name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS committee_onboarding_tasks (
  id INTEGER PRIMARY KEY,
  task_key TEXT NOT NULL UNIQUE,
  stage TEXT NOT NULL,
  title TEXT NOT NULL,
  guidance TEXT NOT NULL,
  module_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','IN_PROGRESS','READY_FOR_REVIEW','VERIFIED','NEEDS_HELP')),
  owner_user_id INTEGER REFERENCES users(id),
  due_on TEXT,
  evidence_reference TEXT,
  note TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL,
  verified_by INTEGER REFERENCES users(id),
  verified_at TEXT,
  review_note TEXT,
  CHECK((status='VERIFIED' AND verified_by IS NOT NULL AND verified_at IS NOT NULL) OR status<>'VERIFIED')
);
CREATE INDEX IF NOT EXISTS committee_onboarding_tasks_status_idx ON committee_onboarding_tasks(status,due_on,stage);
CREATE TABLE IF NOT EXISTS committee_onboarding_task_events (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES committee_onboarding_tasks(id),
  event_type TEXT NOT NULL CHECK(event_type IN ('TASK_UPDATED','SUBMITTED_FOR_REVIEW','VERIFIED','RETURNED','HELP_REQUESTED')),
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id INTEGER NOT NULL REFERENCES users(id),
  note TEXT NOT NULL DEFAULT '',
  evidence_reference TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS committee_onboarding_task_events_task_idx ON committee_onboarding_task_events(task_id,created_at DESC,id DESC);

CREATE TABLE IF NOT EXISTS bylaw_clause_register (
  id INTEGER PRIMARY KEY,
  clause_ref TEXT NOT NULL,
  heading TEXT NOT NULL,
  exact_wording TEXT NOT NULL,
  source_document_reference TEXT NOT NULL,
  source_version TEXT,
  linked_module TEXT,
  operational_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'CAPTURED' CHECK(status IN ('CAPTURED','SOURCE_CHECKED','ADVICE_REQUIRED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL,
  verified_by INTEGER REFERENCES users(id),
  verified_at TEXT,
  review_note TEXT,
  CHECK ((status='SOURCE_CHECKED' AND verified_by IS NOT NULL AND verified_at IS NOT NULL) OR status<>'SOURCE_CHECKED'),
  CHECK (verified_by IS NULL OR verified_by<>created_by)
);
CREATE UNIQUE INDEX IF NOT EXISTS bylaw_clause_register_source_clause_uq ON bylaw_clause_register(source_document_reference,clause_ref);
CREATE INDEX IF NOT EXISTS bylaw_clause_register_status_idx ON bylaw_clause_register(status,clause_ref);
CREATE INDEX IF NOT EXISTS bylaw_clause_register_source_idx ON bylaw_clause_register(source_document_reference);

CREATE TABLE IF NOT EXISTS bylaw_clause_events (
  id INTEGER PRIMARY KEY,
  clause_id INTEGER NOT NULL REFERENCES bylaw_clause_register(id),
  event_type TEXT NOT NULL CHECK(event_type IN ('CLAUSE_CAPTURED','CLAUSE_UPDATED','SOURCE_VERIFIED','ADVICE_FLAGGED','RETURNED')),
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id INTEGER NOT NULL REFERENCES users(id),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS bylaw_clause_events_history_idx ON bylaw_clause_events(clause_id,created_at DESC,id DESC);
CREATE TRIGGER IF NOT EXISTS bylaw_clause_events_no_update BEFORE UPDATE ON bylaw_clause_events BEGIN SELECT RAISE(ABORT, 'bylaw clause history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS bylaw_clause_events_no_delete BEFORE DELETE ON bylaw_clause_events BEGIN SELECT RAISE(ABORT, 'bylaw clause history is append-only'); END;

CREATE TABLE IF NOT EXISTS audit_log (
  seq INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  actor_id INTEGER,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  payload TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL
);
`;

/**
 * Opens (or creates) the database file with safe pragmas.
 * @param {string} path
 * @returns {DatabaseSync}
 */
export function openDatabase(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  return db;
}

/**
 * Creates tables if missing and records the schema version in PRAGMA user_version.
 * @param {DatabaseSync} db
 */
export function migrate(db) {
  return transaction(db, () => {
  const previousSchemaVersion = one(db, 'PRAGMA user_version')?.user_version ?? 0;
  db.exec(SCHEMA);
  // Schema v49: make database posting invariants explicit on existing installations.
  if (previousSchemaVersion < 49) {
    transaction(db, () => {
      db.exec('DROP TRIGGER IF EXISTS journal_post_balance_guard');
      db.exec(`
        CREATE TRIGGER journal_post_balance_guard BEFORE UPDATE OF status ON journal_entries WHEN OLD.status='DRAFT' AND NEW.status='POSTED' BEGIN
          SELECT CASE WHEN (SELECT COUNT(*) FROM journal_lines WHERE entry_id=OLD.id)<2 THEN RAISE(ABORT,'posted journal requires at least two lines') END;
          SELECT CASE WHEN (SELECT COALESCE(SUM(amount_paise),0) FROM journal_lines WHERE entry_id=OLD.id AND side='DEBIT')<>(SELECT COALESCE(SUM(amount_paise),0) FROM journal_lines WHERE entry_id=OLD.id AND side='CREDIT') THEN RAISE(ABORT,'journal debits and credits must balance') END;
  SELECT CASE WHEN OLD.reversal_of_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM journal_lines original
      WHERE original.entry_id=OLD.reversal_of_id
        AND NOT EXISTS (SELECT 1 FROM journal_lines reversal WHERE reversal.entry_id=OLD.id
          AND reversal.account_code=original.account_code
          AND reversal.side<>original.side
          AND reversal.amount_paise=original.amount_paise))
    OR EXISTS (SELECT 1 FROM journal_lines reversal
      WHERE reversal.entry_id=OLD.id
        AND NOT EXISTS (SELECT 1 FROM journal_lines original WHERE original.entry_id=OLD.reversal_of_id
          AND original.account_code=reversal.account_code
          AND original.side<>reversal.side
          AND original.amount_paise=reversal.amount_paise))
  ) THEN RAISE(ABORT,'reversal journal must exactly invert the original') END;
          SELECT CASE WHEN NEW.posted_by=OLD.created_by THEN RAISE(ABORT,'journal maker cannot post own entry') END;
          SELECT CASE WHEN EXISTS (SELECT 1 FROM journal_lines l JOIN ledger_accounts a ON a.account_code=l.account_code WHERE l.entry_id=OLD.id AND a.active<>1) THEN RAISE(ABORT,'posted journal requires active ledger accounts') END;
          SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM accounting_periods p WHERE p.id=OLD.period_id AND p.status='OPEN' AND OLD.entry_date BETWEEN p.start_on AND p.end_on) THEN RAISE(ABORT,'accounting period is locked') END;
        END;
      `);
    });
  }
  // Schema v48: replace the original line-update guard, which checked only OLD.entry_id.
  // Existing databases already have that trigger, so CREATE TRIGGER IF NOT EXISTS is insufficient.
  if (previousSchemaVersion < 48) {
    transaction(db, () => {
      db.exec('DROP TRIGGER IF EXISTS journal_posted_line_no_update');
      db.exec(`
        CREATE TRIGGER journal_posted_line_no_update BEFORE UPDATE ON journal_lines
        WHEN EXISTS (SELECT 1 FROM journal_entries e WHERE e.id=OLD.entry_id AND e.status='POSTED')
          OR NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.id=NEW.entry_id AND e.status='DRAFT')
        BEGIN
          SELECT RAISE(ABORT,'journal lines may only be changed while attached to a draft entry');
        END;
      `);
    });
  }
  // Schema v43: extend existing audit observations without rewriting their original wording.
  const observationColumns = db.prepare('PRAGMA table_info(audit_observations)').all().map((column) => column.name);
  if (!observationColumns.includes('financial_year')) db.exec('ALTER TABLE audit_observations ADD COLUMN financial_year TEXT');
  if (!observationColumns.includes('audit_report_reference')) db.exec('ALTER TABLE audit_observations ADD COLUMN audit_report_reference TEXT');
  if (!observationColumns.includes('amount_paise')) db.exec('ALTER TABLE audit_observations ADD COLUMN amount_paise INTEGER CHECK (amount_paise IS NULL OR amount_paise >= 0)');
  if (!observationColumns.includes('statutory_reference')) db.exec('ALTER TABLE audit_observations ADD COLUMN statutory_reference TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS audit_observation_events (
    id INTEGER PRIMARY KEY,
    observation_id INTEGER NOT NULL REFERENCES audit_observations(id),
    event_type TEXT NOT NULL CHECK (event_type IN ('CREATED','MANAGEMENT_RESPONSE_UPDATED','CLOSED_VERIFIED')),
    from_status TEXT, to_status TEXT, note TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    actor_id INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS audit_observation_events_history_idx ON audit_observation_events(observation_id, created_at DESC, id DESC)');
  db.exec(`CREATE TRIGGER IF NOT EXISTS audit_observation_events_no_update BEFORE UPDATE ON audit_observation_events BEGIN SELECT RAISE(ABORT, 'audit observation history is append-only'); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS audit_observation_events_no_delete BEFORE DELETE ON audit_observation_events BEGIN SELECT RAISE(ABORT, 'audit observation history is append-only'); END`);
  // Schema v46: preserve the committee resolution that authorises a procurement requirement.
  const procurementRequestColumns = db.prepare('PRAGMA table_info(procurement_requests)').all().map((column) => column.name);
  if (!procurementRequestColumns.includes('resolution_id')) db.exec('ALTER TABLE procurement_requests ADD COLUMN resolution_id INTEGER REFERENCES meeting_resolutions(id)');
  db.exec('CREATE INDEX IF NOT EXISTS procurement_requests_resolution_idx ON procurement_requests(resolution_id)');
  // Schema v44: add a source-first registered bye-law clause register and immutable history.
  db.exec(`CREATE TABLE IF NOT EXISTS bylaw_clause_register (
    id INTEGER PRIMARY KEY,
    clause_ref TEXT NOT NULL, heading TEXT NOT NULL, exact_wording TEXT NOT NULL,
    source_document_reference TEXT NOT NULL, source_version TEXT, linked_module TEXT,
    operational_note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'CAPTURED' CHECK(status IN ('CAPTURED','SOURCE_CHECKED','ADVICE_REQUIRED')),
    created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
    updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL,
    verified_by INTEGER REFERENCES users(id), verified_at TEXT, review_note TEXT,
    CHECK ((status='SOURCE_CHECKED' AND verified_by IS NOT NULL AND verified_at IS NOT NULL) OR status<>'SOURCE_CHECKED'),
    CHECK (verified_by IS NULL OR verified_by<>created_by)
  )`);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS bylaw_clause_register_source_clause_uq ON bylaw_clause_register(source_document_reference,clause_ref)');
  db.exec('CREATE INDEX IF NOT EXISTS bylaw_clause_register_status_idx ON bylaw_clause_register(status,clause_ref)');
  db.exec('CREATE INDEX IF NOT EXISTS bylaw_clause_register_source_idx ON bylaw_clause_register(source_document_reference)');
  db.exec(`CREATE TABLE IF NOT EXISTS bylaw_clause_events (
    id INTEGER PRIMARY KEY, clause_id INTEGER NOT NULL REFERENCES bylaw_clause_register(id),
    event_type TEXT NOT NULL CHECK(event_type IN ('CLAUSE_CAPTURED','CLAUSE_UPDATED','SOURCE_VERIFIED','ADVICE_FLAGGED','RETURNED')),
    from_status TEXT, to_status TEXT NOT NULL, actor_id INTEGER NOT NULL REFERENCES users(id),
    note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS bylaw_clause_events_history_idx ON bylaw_clause_events(clause_id,created_at DESC,id DESC)');
  db.exec(`CREATE TRIGGER IF NOT EXISTS bylaw_clause_events_no_update BEFORE UPDATE ON bylaw_clause_events BEGIN SELECT RAISE(ABORT, 'bylaw clause history is append-only'); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS bylaw_clause_events_no_delete BEFORE DELETE ON bylaw_clause_events BEGIN SELECT RAISE(ABORT, 'bylaw clause history is append-only'); END`);
  // Upgrade databases created before expense categorisation was introduced.
  const voucherColumns = db.prepare('PRAGMA table_info(vouchers)').all().map((column) => column.name);
  if (!voucherColumns.includes('expense_category')) {
    db.exec("ALTER TABLE vouchers ADD COLUMN expense_category TEXT NOT NULL DEFAULT 'OTHER'");
  }
  // Expand the controlled migration ledger without losing historical batch records.
  const migrationBatchSql = one(db, "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'migration_batches'")?.sql ?? '';
  if (migrationBatchSql && !migrationBatchSql.includes("'MEMBERS'")) {
    db.exec(`
      CREATE TABLE migration_batches_v20 (
        id INTEGER PRIMARY KEY,
        batch_ref TEXT NOT NULL UNIQUE,
        entity TEXT NOT NULL CHECK (entity IN ('VENDORS','ASSETS','FLATS','MEMBERS')),
        filename TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        preview_json TEXT NOT NULL,
        created_ids_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'PREVIEWED' CHECK (status IN ('PREVIEWED','APPLIED','ROLLED_BACK')),
        created_by INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL,
        applied_at TEXT,
        rolled_back_at TEXT
      );
      INSERT INTO migration_batches_v20 (id,batch_ref,entity,filename,sha256,payload_json,preview_json,created_ids_json,status,created_by,created_at,applied_at,rolled_back_at)
        SELECT id,batch_ref,entity,filename,sha256,payload_json,preview_json,created_ids_json,status,created_by,created_at,applied_at,rolled_back_at FROM migration_batches;
      DROP TABLE migration_batches;
      ALTER TABLE migration_batches_v20 RENAME TO migration_batches;
      CREATE INDEX migration_batches_status_idx ON migration_batches(status, created_at);
    `);
  }
  const approvalSql = one(db, "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'approvals'")?.sql ?? '';
  if (!approvalSql.includes('VOUCHER_PAYMENT')) {
    db.exec(`CREATE TABLE approvals_v9 (
      id INTEGER PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('INTEREST_WAIVER','DEPOSIT_REFUND','BILL_VOID','PAYMENT_REVERSAL','VOUCHER_PAYMENT')),
      ref_id INTEGER NOT NULL,
      amount_paise INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      maker_id INTEGER NOT NULL REFERENCES users(id),
      checker_id INTEGER REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
      created_at TEXT NOT NULL,
      decided_at TEXT
    );
    INSERT INTO approvals_v9 (id, kind, ref_id, amount_paise, reason, maker_id, checker_id, status, created_at, decided_at)
      SELECT id, kind, ref_id, amount_paise, reason, maker_id, checker_id, status, created_at, decided_at FROM approvals;
    DROP TABLE approvals;
    ALTER TABLE approvals_v9 RENAME TO approvals;`);
  }
  const voucherVendorColumns = db.prepare('PRAGMA table_info(vouchers)').all().map((column) => column.name);
  if (!voucherVendorColumns.includes('vendor_id')) {
    db.exec('ALTER TABLE vouchers ADD COLUMN vendor_id INTEGER REFERENCES vendors(id)');
  }
  db.exec('CREATE INDEX IF NOT EXISTS vouchers_vendor_id_paid_on_idx ON vouchers(vendor_id, paid_on, status)');
  // Backfill only exact, unique vendor-name matches once. Ambiguous and unmatched legacy rows remain unlinked for human review.
  if (previousSchemaVersion < 29) {
    db.exec(`UPDATE vouchers
      SET vendor_id = (
        SELECT v.id FROM vendors v
        WHERE lower(trim(v.name)) = lower(trim(vouchers.vendor_name))
      )
      WHERE vendor_id IS NULL
        AND 1 = (
          SELECT COUNT(*) FROM vendors v
          WHERE lower(trim(v.name)) = lower(trim(vouchers.vendor_name))
        )`);
  }
  const voucherStatusColumns = db.prepare('PRAGMA table_info(vouchers)').all().map((column) => column.name);
  if (!voucherStatusColumns.includes('status')) db.exec("ALTER TABLE vouchers ADD COLUMN status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING_APPROVAL','APPROVED','REJECTED'))");
  const workOrderColumns = db.prepare('PRAGMA table_info(work_orders)').all().map((column) => column.name);
  if (!workOrderColumns.includes('closure_note')) db.exec('ALTER TABLE work_orders ADD COLUMN closure_note TEXT');
  if (!workOrderColumns.includes('member_request_id')) db.exec('ALTER TABLE work_orders ADD COLUMN member_request_id INTEGER REFERENCES member_requests(id)');
  db.exec('CREATE INDEX IF NOT EXISTS work_orders_member_request_idx ON work_orders(member_request_id, status)');
  const meetingColumns = db.prepare('PRAGMA table_info(committee_meetings)').all().map((column) => column.name);
  if (!meetingColumns.includes('quorum_required')) db.exec('ALTER TABLE committee_meetings ADD COLUMN quorum_required INTEGER');
  if (!meetingColumns.includes('notice_reference')) db.exec('ALTER TABLE committee_meetings ADD COLUMN notice_reference TEXT');
  const requestColumns = db.prepare('PRAGMA table_info(member_requests)').all().map((column) => column.name);
  if (!requestColumns.includes('assignee_user_id')) db.exec('ALTER TABLE member_requests ADD COLUMN assignee_user_id INTEGER REFERENCES users(id)');
  if (!requestColumns.includes('progress_note')) db.exec('ALTER TABLE member_requests ADD COLUMN progress_note TEXT');
  if (!requestColumns.includes('updated_at')) db.exec('ALTER TABLE member_requests ADD COLUMN updated_at TEXT');
  if (!requestColumns.includes('resolved_at')) db.exec('ALTER TABLE member_requests ADD COLUMN resolved_at TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS member_request_feedback_user_idx ON member_request_feedback(user_id, created_at)');
  const actionColumns = db.prepare('PRAGMA table_info(committee_actions)').all().map((column) => column.name);
  if (!actionColumns.includes('attention_source_key')) db.exec('ALTER TABLE committee_actions ADD COLUMN attention_source_key TEXT');
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS committee_action_attention_active_idx ON committee_actions(attention_source_key) WHERE attention_source_key IS NOT NULL AND status IN ('OPEN','IN_PROGRESS')");

  if (!actionColumns.includes('completed_by')) db.exec('ALTER TABLE committee_actions ADD COLUMN completed_by INTEGER REFERENCES users(id)');
  if (!actionColumns.includes('closure_review_status')) db.exec("ALTER TABLE committee_actions ADD COLUMN closure_review_status TEXT NOT NULL DEFAULT 'NOT_SUBMITTED' CHECK (closure_review_status IN ('NOT_SUBMITTED','PENDING','VERIFIED','RETURNED','LEGACY'))");
  if (!actionColumns.includes('closure_review_note')) db.exec('ALTER TABLE committee_actions ADD COLUMN closure_review_note TEXT');
  if (!actionColumns.includes('closure_evidence_reference')) db.exec('ALTER TABLE committee_actions ADD COLUMN closure_evidence_reference TEXT');
  if (!actionColumns.includes('closure_verified_by')) db.exec('ALTER TABLE committee_actions ADD COLUMN closure_verified_by INTEGER REFERENCES users(id)');
  if (!actionColumns.includes('closure_verified_at')) db.exec('ALTER TABLE committee_actions ADD COLUMN closure_verified_at TEXT');
  db.exec("UPDATE committee_actions SET closure_review_status = 'LEGACY' WHERE status = 'DONE' AND closure_review_status = 'NOT_SUBMITTED'");
  db.exec('CREATE INDEX IF NOT EXISTS committee_actions_closure_review_idx ON committee_actions(status,closure_review_status,due_on)');
  db.exec(`CREATE TABLE IF NOT EXISTS committee_action_events (
    id INTEGER PRIMARY KEY,
    action_id INTEGER NOT NULL REFERENCES committee_actions(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL CHECK (event_type IN ('CREATED','STATUS_CHANGED','CLOSURE_SUBMITTED','CLOSURE_VERIFIED','CLOSURE_RETURNED')),
    from_status TEXT,
    to_status TEXT,
    note TEXT,
    evidence_reference TEXT,
    actor_id INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS committee_action_events_action_idx ON committee_action_events(action_id,created_at DESC,id DESC)');
  db.exec(`CREATE TABLE IF NOT EXISTS committee_action_changes (
    id INTEGER PRIMARY KEY,
    action_id INTEGER NOT NULL REFERENCES committee_actions(id) ON DELETE CASCADE,
    previous_owner TEXT NOT NULL,
    new_owner TEXT NOT NULL,
    previous_due_on TEXT,
    new_due_on TEXT,
    reason TEXT NOT NULL,
    actor_id INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS committee_action_changes_action_idx ON committee_action_changes(action_id,created_at DESC,id DESC)');

  if (!actionColumns.includes('closure_note')) db.exec('ALTER TABLE committee_actions ADD COLUMN closure_note TEXT');
  if (!actionColumns.includes('resolution_id')) db.exec('ALTER TABLE committee_actions ADD COLUMN resolution_id INTEGER REFERENCES meeting_resolutions(id)');
  if (!workOrderColumns.includes('assignee_user_id')) db.exec('ALTER TABLE work_orders ADD COLUMN assignee_user_id INTEGER REFERENCES users(id)');
  if (!actionColumns.includes('assignee_user_id')) db.exec('ALTER TABLE committee_actions ADD COLUMN assignee_user_id INTEGER REFERENCES users(id)');

  // Schema v40: preserve source-transcribed roster entries even when term dates are not yet known.
  const rosterColumns = db.prepare('PRAGMA table_info(committee_roster)').all();
  const rosterStart = rosterColumns.find((column) => column.name === 'term_start');
  const rosterSql = one(db, "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'committee_roster'")?.sql ?? '';
  if (rosterStart?.notnull || !rosterSql.includes("'COMMITTEE_MEMBER'")) {
    db.exec(`
      CREATE TABLE committee_roster_v40 (
        id INTEGER PRIMARY KEY,
        person_name TEXT NOT NULL CHECK (length(trim(person_name)) BETWEEN 2 AND 120),
        office_role TEXT NOT NULL CHECK (office_role IN ('PRESIDENT','SECRETARY','TREASURER','COMMITTEE_MEMBER')),
        membership_kind TEXT NOT NULL CHECK (membership_kind IN ('OFFICE_BEARER','COMMITTEE_MEMBER','ELECTED_MEMBER','COOPTED_MEMBER')),
        term_start TEXT,
        term_end TEXT,
        source_reference TEXT NOT NULL CHECK (length(trim(source_reference)) >= 4),
        note TEXT NOT NULL CHECK (length(trim(note)) >= 8),
        review_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING','VERIFIED','REJECTED')),
        created_by INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL,
        verified_by INTEGER REFERENCES users(id),
        verified_at TEXT,
        review_note TEXT,
        CHECK (term_start IS NULL OR term_end IS NULL OR term_end >= term_start),
        CHECK ((review_status='PENDING' AND verified_by IS NULL AND verified_at IS NULL) OR (review_status IN ('VERIFIED','REJECTED') AND verified_by IS NOT NULL AND verified_at IS NOT NULL)),
        CHECK (verified_by IS NULL OR verified_by <> created_by)
      );
      INSERT INTO committee_roster_v40 SELECT * FROM committee_roster;
      DROP TABLE committee_roster;
      ALTER TABLE committee_roster_v40 RENAME TO committee_roster;
      CREATE INDEX committee_roster_term_idx ON committee_roster(review_status,term_start,term_end);
      CREATE INDEX committee_roster_name_idx ON committee_roster(person_name COLLATE NOCASE);
    `);
  }

  // Schema v41: explicit, independently reviewed links between a verified committee person and an existing login account.
  db.exec(`
    CREATE TABLE IF NOT EXISTS committee_roster_user_links (
      id INTEGER PRIMARY KEY,
      roster_id INTEGER NOT NULL REFERENCES committee_roster(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','VERIFIED','REJECTED')),
      purpose_note TEXT NOT NULL CHECK (length(trim(purpose_note)) >= 8),
      created_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_at TEXT,
      review_note TEXT,
      CHECK ((status='PENDING' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (status IN ('VERIFIED','REJECTED') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
      CHECK (reviewed_by IS NULL OR reviewed_by <> created_by),
      UNIQUE(roster_id,user_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS committee_roster_link_verified_person_idx ON committee_roster_user_links(roster_id) WHERE status='VERIFIED';
    CREATE UNIQUE INDEX IF NOT EXISTS committee_roster_link_verified_user_idx ON committee_roster_user_links(user_id) WHERE status='VERIFIED';
    CREATE INDEX IF NOT EXISTS committee_roster_link_queue_idx ON committee_roster_user_links(status,created_at);
  `);

  // Schema v45: controlled gate operators, member decisions and append-only visitor history.
  db.exec(`
    CREATE TABLE IF NOT EXISTS gate_operators (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
      gate_label TEXT NOT NULL DEFAULT 'Main Gate',
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      created_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      deactivated_by INTEGER REFERENCES users(id),
      deactivated_at TEXT
    );
    CREATE INDEX IF NOT EXISTS gate_operators_active_idx ON gate_operators(active,user_id);
    CREATE TABLE IF NOT EXISTS gate_visits (
      id INTEGER PRIMARY KEY,
      visit_ref TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL CHECK(category IN ('VISITOR','FOOD_DELIVERY','COURIER','CAB','DOMESTIC_HELP','SERVICE_TECHNICIAN','MOVERS','OTHER')),
      provider TEXT NOT NULL DEFAULT '',
      person_name TEXT NOT NULL,
      phone TEXT,
      flat_id INTEGER NOT NULL REFERENCES flats(id),
      vehicle TEXT,
      package_ref TEXT,
      purpose_note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'AWAITING_MEMBER' CHECK(status IN ('AWAITING_MEMBER','APPROVED','DENIED','ADMITTED','EXITED','CANCELLED','EXPIRED')),
      member_response TEXT,
      member_responded_by INTEGER REFERENCES users(id),
      member_responded_at TEXT,
      admitted_at TEXT,
      exited_at TEXT,
      created_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS gate_visits_flat_status_idx ON gate_visits(flat_id,status,created_at DESC);
    CREATE INDEX IF NOT EXISTS gate_visits_status_date_idx ON gate_visits(status,created_at DESC);
    CREATE TABLE IF NOT EXISTS gate_visit_events (
      id INTEGER PRIMARY KEY,
      visit_id INTEGER NOT NULL REFERENCES gate_visits(id),
      event_type TEXT NOT NULL CHECK(event_type IN ('REQUESTED','MEMBER_APPROVED','MEMBER_DENIED','ADMITTED','EXITED','CANCELLED','EXPIRED')),
      actor_id INTEGER NOT NULL REFERENCES users(id),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS gate_visit_events_history_idx ON gate_visit_events(visit_id,created_at,id);
    CREATE TRIGGER IF NOT EXISTS gate_visit_events_no_update BEFORE UPDATE ON gate_visit_events BEGIN SELECT RAISE(ABORT, 'gate visit history is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS gate_visit_events_no_delete BEFORE DELETE ON gate_visit_events BEGIN SELECT RAISE(ABORT, 'gate visit history is append-only'); END;
  `);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  const defaults = [['SECURITY','Security'],['HOUSEKEEPING','Housekeeping'],['ELECTRICITY','Common electricity'],['WATER','Water and tankers'],['LIFT','Lift and AMC'],['REPAIRS','Repairs and plumbing'],['GARDEN','Garden and amenities'],['DIESEL','DG and diesel'],['ADMIN','Administration'],['INSURANCE','Insurance and taxes'],['OTHER','Other expenses']];
  const insertCategory = db.prepare('INSERT OR IGNORE INTO expense_categories (code, label, created_at) VALUES (?, ?, ?)');
  const now = new Date().toISOString();
  for (const [code, label] of defaults) insertCategory.run(code, label, now);
  });
}

/**
 * Runs fn inside BEGIN IMMEDIATE ... COMMIT, rolling back on any error.
 * @template T
 * @param {DatabaseSync} db
 * @param {() => T} fn
 * @returns {T}
 */
export function transaction(db, fn) {
  const depth = txDepth.get(db) ?? 0;
  if (depth > 0) {
    // Nested call (for example an approval that reverses a payment): use a savepoint instead.
    const name = `hsms_sp_${depth}`;
    db.exec(`SAVEPOINT ${name}`);
    txDepth.set(db, depth + 1);
    try {
      const result = fn();
      db.exec(`RELEASE ${name}`);
      return result;
    } catch (err) {
      db.exec(`ROLLBACK TO ${name}`);
      db.exec(`RELEASE ${name}`);
      throw err;
    } finally {
      txDepth.set(db, depth);
    }
  }
  txDepth.set(db, 1);
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    txDepth.set(db, 0);
  }
}

/**
 * Single-row query. Returns null when nothing matches.
 * @param {DatabaseSync} db
 * @param {string} sql
 * @param {...any} params
 * @returns {Record<string, any>|null}
 */
export function one(db, sql, ...params) {
  return db.prepare(sql).get(...params) ?? null;
}

/**
 * Multi-row query.
 * @param {DatabaseSync} db
 * @param {string} sql
 * @param {...any} params
 * @returns {Record<string, any>[]}
 */
export function many(db, sql, ...params) {
  return db.prepare(sql).all(...params);
}

/**
 * Executes a write statement.
 * @param {DatabaseSync} db
 * @param {string} sql
 * @param {...any} params
 * @returns {{ changes: number, lastId: number }}
 */
export function run(db, sql, ...params) {
  const result = db.prepare(sql).run(...params);
  return { changes: Number(result.changes), lastId: Number(result.lastInsertRowid) };
}

/**
 * Gapless sequence per name (for receipt numbers). Call inside transaction().
 * @param {DatabaseSync} db
 * @param {string} name
 * @returns {number} next value, starting at 1
 */
export function nextCounter(db, name) {
  run(db, 'INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1', name);
  return one(db, 'SELECT value FROM counters WHERE name = ?', name).value;
}

/**
 * @param {DatabaseSync} db
 * @param {string} key
 * @returns {string|null}
 */
export function getMeta(db, key) {
  return one(db, 'SELECT value FROM meta WHERE key = ?', key)?.value ?? null;
}

/**
 * @param {DatabaseSync} db
 * @param {string} key
 * @param {string} value
 */
export function setMeta(db, key, value) {
  run(db, 'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}
