import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rm } from 'node:fs/promises';
import { many, migrate, one, run } from '../src/db.js';
import {
  createAccountingPeriod, createJournalDraft, createLedgerAccount, createReversalDraft,
  lockAccountingPeriod, postJournalDraft, trialBalance,
} from '../src/ledger.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

async function fixture() {
  const dir=await makeTempDir();
  const db=openTestDb(dir);
  const {secretaryId}=seedSociety(db);
  const treasurerId=run(db,"INSERT INTO users (name,role,active,created_at) VALUES ('Treasurer Sample','TREASURER',1,'2026-01-01T00:00:00.000Z')").lastId;
  createLedgerAccount(db,{accountCode:'BANK_MAIN',accountName:'Main bank',accountType:'ASSET',actorId:secretaryId});
  createLedgerAccount(db,{accountCode:'MEMBER_ADVANCE',accountName:'Member advances',accountType:'LIABILITY',actorId:secretaryId});
  createLedgerAccount(db,{accountCode:'MAINT_INCOME',accountName:'Maintenance income',accountType:'INCOME',actorId:secretaryId});
  const period=createAccountingPeriod(db,{periodKey:'FY26_TEST',startOn:'2026-04-01',endOn:'2027-03-31',actorId:secretaryId});
  return {db,dir,secretaryId,treasurerId,periodId:period.periodId,close:async()=>{db.close();await rm(dir,{recursive:true,force:true});}};
}
const receiptDraft=(sourceRef='SYNTHETIC-RECEIPT-001')=>({
  entryDate:'2026-12-25',description:'Synthetic member receipt allocation',sourceType:'SYNTHETIC_RECEIPT',
  sourceRef,currency:'INR',lines:[
    {accountCode:'BANK_MAIN',side:'DEBIT',amountPaise:125050,memo:'Synthetic bank credit'},
    {accountCode:'MEMBER_ADVANCE',side:'CREDIT',amountPaise:125050,memo:'Synthetic member advance'},
  ],
});

test('creates a draft and posts it only through a different checker',async()=>{
 const f=await fixture();try{
  const draft=createJournalDraft(f.db,{draft:receiptDraft(),periodId:f.periodId,makerId:f.secretaryId});
  assert.equal(draft.status,'DRAFT');
  assert.equal(one(f.db,'SELECT status FROM journal_entries WHERE id=?',draft.entryId).status,'DRAFT');
  assert.throws(()=>postJournalDraft(f.db,{entryId:draft.entryId,checkerId:f.secretaryId}),/cannot post their own/);
  const posted=postJournalDraft(f.db,{entryId:draft.entryId,checkerId:f.treasurerId});
  assert.equal(posted.status,'POSTED');
  assert.equal(posted.debitPaise,125050);
  assert.equal(posted.creditPaise,125050);
 }finally{await f.close();}
});

test('rejects one-paisa imbalance and unknown or inactive accounts before creating a draft',async()=>{
 const f=await fixture();try{
  const bad=receiptDraft();bad.lines[1].amountPaise-=1;
  assert.throws(()=>createJournalDraft(f.db,{draft:bad,periodId:f.periodId,makerId:f.secretaryId}),/balance exactly to the paisa/);
  const unknown=receiptDraft();unknown.lines[1].accountCode='NO_SUCH_ACCOUNT';
  assert.throws(()=>createJournalDraft(f.db,{draft:unknown,periodId:f.periodId,makerId:f.secretaryId}),/missing or inactive/);
  assert.equal(one(f.db,'SELECT COUNT(*) AS n FROM journal_entries').n,0);
 }finally{await f.close();}
});

test('source reference prevents duplicate journal creation',async()=>{
 const f=await fixture();try{
  createJournalDraft(f.db,{draft:receiptDraft(),periodId:f.periodId,makerId:f.secretaryId});
  assert.throws(()=>createJournalDraft(f.db,{draft:receiptDraft(),periodId:f.periodId,makerId:f.secretaryId}),/UNIQUE constraint failed/);
  assert.equal(one(f.db,'SELECT COUNT(*) AS n FROM journal_entries').n,1);
 }finally{await f.close();}
});

test('posted journal headers and lines cannot be edited or deleted',async()=>{
 const f=await fixture();try{
  const d=createJournalDraft(f.db,{draft:receiptDraft(),periodId:f.periodId,makerId:f.secretaryId});
  postJournalDraft(f.db,{entryId:d.entryId,checkerId:f.treasurerId});
  assert.throws(()=>run(f.db,'UPDATE journal_entries SET description=? WHERE id=?','tampered',d.entryId),/immutable|only be changed while attached to a draft entry/);
  assert.throws(()=>run(f.db,'UPDATE journal_lines SET amount_paise=1 WHERE entry_id=?',d.entryId),/immutable|only be changed while attached to a draft entry/);
  assert.throws(()=>run(f.db,'DELETE FROM journal_lines WHERE entry_id=?',d.entryId),/immutable/);
  assert.throws(()=>run(f.db,'DELETE FROM journal_entries WHERE id=?',d.entryId),/cannot be deleted/);
  assert.throws(()=>run(f.db,"UPDATE ledger_accounts SET account_type='EXPENSE' WHERE account_code='BANK_MAIN'"),/cannot change/);
 }finally{await f.close();}
});

test('reversal creates a separate exact opposite journal; original evidence remains intact',async()=>{
 const f=await fixture();try{
  const d=createJournalDraft(f.db,{draft:receiptDraft(),periodId:f.periodId,makerId:f.secretaryId});
  postJournalDraft(f.db,{entryId:d.entryId,checkerId:f.treasurerId});
  const reversal=createReversalDraft(f.db,{entryId:d.entryId,reversalDate:'2026-12-26',periodId:f.periodId,makerId:f.treasurerId,reason:'Synthetic correction for test'});
  assert.equal(reversal.status,'DRAFT');
  const lines=many(f.db,'SELECT account_code,side,amount_paise FROM journal_lines WHERE entry_id=? ORDER BY line_no',reversal.entryId);
  assert.deepEqual(lines.map(x=>[x.account_code,x.side,x.amount_paise]),[
   ['BANK_MAIN','CREDIT',125050],['MEMBER_ADVANCE','DEBIT',125050]
  ]);
  postJournalDraft(f.db,{entryId:reversal.entryId,checkerId:f.secretaryId});
  assert.equal(one(f.db,'SELECT status FROM journal_entries WHERE id=?',d.entryId).status,'POSTED');
  assert.equal(one(f.db,'SELECT reversal_of_id FROM journal_entries WHERE id=?',reversal.entryId).reversal_of_id,d.entryId);
  assert.throws(()=>createReversalDraft(f.db,{entryId:d.entryId,reversalDate:'2026-12-27',periodId:f.periodId,makerId:f.treasurerId,reason:'Second reversal attempt'}),/already has a reversal/);
  const tb=trialBalance(f.db);
  assert.equal(tb.balanced,true);
  assert.equal(tb.totalDebitPaise,tb.totalCreditPaise);
  assert.equal(tb.rows.find(x=>x.account_code==='BANK_MAIN').debit_paise,125050);
  assert.equal(tb.rows.find(x=>x.account_code==='BANK_MAIN').credit_paise,125050);
 }finally{await f.close();}
});

test('trial balance excludes drafts and reports posted balances by account',async()=>{
 const f=await fixture();try{
  const d=createJournalDraft(f.db,{draft:receiptDraft(),periodId:f.periodId,makerId:f.secretaryId});
  assert.equal(trialBalance(f.db).totalDebitPaise,0);
  postJournalDraft(f.db,{entryId:d.entryId,checkerId:f.treasurerId});
  const tb=trialBalance(f.db,{fromOn:'2026-04-01',toOn:'2027-03-31'});
  assert.equal(tb.totalDebitPaise,125050);
  assert.equal(tb.totalCreditPaise,125050);
  assert.equal(tb.balanced,true);
 }finally{await f.close();}
});

test('period cannot be locked while drafts remain and locked periods reject new drafts',async()=>{
 const f=await fixture();try{
  const d=createJournalDraft(f.db,{draft:receiptDraft(),periodId:f.periodId,makerId:f.secretaryId});
  assert.throws(()=>lockAccountingPeriod(f.db,{periodId:f.periodId,actorId:f.treasurerId,note:'Month-end close review complete'}),/draft journals/);
  postJournalDraft(f.db,{entryId:d.entryId,checkerId:f.treasurerId});
  lockAccountingPeriod(f.db,{periodId:f.periodId,actorId:f.treasurerId,note:'Month-end close review complete'});
  assert.equal(one(f.db,'SELECT status FROM accounting_periods WHERE id=?',f.periodId).status,'LOCKED');
  assert.throws(()=>run(f.db,'UPDATE accounting_periods SET start_on=? WHERE id=?','2026-04-02',f.periodId),/identity and locked close evidence are immutable/);
  assert.throws(()=>run(f.db,'UPDATE accounting_periods SET lock_note=? WHERE id=?','tampered close evidence',f.periodId),/identity and locked close evidence are immutable/);
  assert.throws(()=>createJournalDraft(f.db,{draft:receiptDraft('AFTER-LOCK'),periodId:f.periodId,makerId:f.secretaryId}),/locked/);
  assert.throws(()=>lockAccountingPeriod(f.db,{periodId:f.periodId,actorId:f.secretaryId,note:'Try reopening a locked period'}),/already locked/);
 }finally{await f.close();}
});

test('overlapping accounting periods are rejected',async()=>{
 const f=await fixture();try{
  assert.throws(()=>createAccountingPeriod(f.db,{periodKey:'OVERLAP',startOn:'2026-12-01',endOn:'2027-04-01',actorId:f.treasurerId}),/overlaps/);
 }finally{await f.close();}
});

test('draft journal lines cannot be reassigned into a posted journal',async()=>{
 const f=await fixture();try{
  const posted=createJournalDraft(f.db,{draft:receiptDraft('SYNTHETIC-POSTED-TARGET'),periodId:f.periodId,makerId:f.secretaryId});
  postJournalDraft(f.db,{entryId:posted.entryId,checkerId:f.treasurerId});
  const draft=createJournalDraft(f.db,{draft:receiptDraft('SYNTHETIC-DRAFT-SOURCE'),periodId:f.periodId,makerId:f.secretaryId});
  const beforePosted=many(f.db,'SELECT id,entry_id,line_no,account_code,side,amount_paise,memo FROM journal_lines WHERE entry_id=? ORDER BY line_no',posted.entryId);
  const draftLine=one(f.db,'SELECT id FROM journal_lines WHERE entry_id=? ORDER BY line_no LIMIT 1',draft.entryId);
  assert.throws(
   ()=>run(f.db,'UPDATE journal_lines SET entry_id=?,line_no=? WHERE id=?',posted.entryId,3,draftLine.id),
   /only be changed while attached to a draft entry/,
  );
  const afterPosted=many(f.db,'SELECT id,entry_id,line_no,account_code,side,amount_paise,memo FROM journal_lines WHERE entry_id=? ORDER BY line_no',posted.entryId);
  assert.deepEqual(afterPosted,beforePosted);
  assert.equal(one(f.db,'SELECT entry_id FROM journal_lines WHERE id=?',draftLine.id).entry_id,draft.entryId);
  assert.equal(one(f.db,'SELECT status FROM journal_entries WHERE id=?',posted.entryId).status,'POSTED');
 }finally{await f.close();}
});

test('schema upgrade replaces the vulnerable posted-line update trigger on existing databases',async()=>{
 const f=await fixture();try{
  const posted=createJournalDraft(f.db,{draft:receiptDraft('SYNTHETIC-MIGRATION-POSTED'),periodId:f.periodId,makerId:f.secretaryId});
  postJournalDraft(f.db,{entryId:posted.entryId,checkerId:f.treasurerId});
  const draft=createJournalDraft(f.db,{draft:receiptDraft('SYNTHETIC-MIGRATION-DRAFT'),periodId:f.periodId,makerId:f.secretaryId});
  run(f.db,'DROP TRIGGER journal_posted_line_no_update');
  f.db.exec(`CREATE TRIGGER journal_posted_line_no_update BEFORE UPDATE ON journal_lines
    WHEN EXISTS (SELECT 1 FROM journal_entries e WHERE e.id=OLD.entry_id AND e.status='POSTED')
    BEGIN SELECT RAISE(ABORT,'posted journal lines are immutable'); END;`);
  f.db.exec('PRAGMA user_version = 47');
  migrate(f.db);
  assert.equal(one(f.db,'PRAGMA user_version').user_version,49);
  const draftLine=one(f.db,'SELECT id FROM journal_lines WHERE entry_id=? ORDER BY line_no LIMIT 1',draft.entryId);
  assert.throws(
   ()=>run(f.db,'UPDATE journal_lines SET entry_id=?,line_no=? WHERE id=?',posted.entryId,3,draftLine.id),
   /only be changed while attached to a draft entry/,
  );
 }finally{await f.close();}
});


test('reversal source identifiers cannot be squatted by ordinary journal drafts',async()=>{
 const f=await fixture();try{
  const squat=receiptDraft('SYNTHETIC-UNLINKED-REVERSAL');
  squat.sourceType='JOURNAL_REVERSAL';
  assert.throws(()=>createJournalDraft(f.db,{draft:squat,periodId:f.periodId,makerId:f.secretaryId}),/must be created through the reversal workflow/);
  assert.equal(one(f.db,'SELECT COUNT(*) AS n FROM journal_entries').n,0);
 }finally{await f.close();}
});

test('database rejects direct posted inserts and posting against inactive accounts',async()=>{
 const f=await fixture();try{
  assert.throws(()=>run(f.db,`INSERT INTO journal_entries
   (journal_no,period_id,entry_date,description,source_type,source_ref,status,created_by,created_at,posted_by,posted_at)
   VALUES ('JRN/DIRECT/1',?,'2026-12-25','Direct SQL bypass','SYNTHETIC','DIRECT-POST','POSTED',?,'2026-12-25T00:00:00.000Z',?,'2026-12-25T00:01:00.000Z')`,
   f.periodId,f.secretaryId,f.treasurerId),/must be created as drafts/);
  const draft=createJournalDraft(f.db,{draft:receiptDraft('SYNTHETIC-INACTIVE-ACCOUNT'),periodId:f.periodId,makerId:f.secretaryId});
  run(f.db,`UPDATE ledger_accounts SET active=0 WHERE account_code='BANK_MAIN'`);
  assert.throws(()=>run(f.db,`UPDATE journal_entries SET status='POSTED',posted_by=?,posted_at='2026-12-25T00:02:00.000Z' WHERE id=?`,f.treasurerId,draft.entryId),/active ledger accounts/);
  assert.equal(one(f.db,'SELECT status FROM journal_entries WHERE id=?',draft.entryId).status,'DRAFT');
 }finally{await f.close();}
});

test('trial balance rejects totals beyond JavaScript safe-integer paise precision',async()=>{
 const f=await fixture();try{
  const amount=5_000_000_000_000_000;
  for(const ref of ['SYNTHETIC-LARGE-1','SYNTHETIC-LARGE-2']){
   const draft=receiptDraft(ref);
   draft.lines[0].amountPaise=amount;
   draft.lines[1].amountPaise=amount;
   const entry=createJournalDraft(f.db,{draft,periodId:f.periodId,makerId:f.secretaryId});
   postJournalDraft(f.db,{entryId:entry.entryId,checkerId:f.treasurerId});
  }
  assert.throws(()=>trialBalance(f.db),/safe-integer paise range/);
 }finally{await f.close();}
});

test('reversal rejects invalid calendar dates and inadequate reasons before creating a draft',async()=>{
 const f=await fixture();try{
  const entry=createJournalDraft(f.db,{draft:receiptDraft('SYNTHETIC-REVERSAL-DATE'),periodId:f.periodId,makerId:f.secretaryId});
  postJournalDraft(f.db,{entryId:entry.entryId,checkerId:f.treasurerId});
  assert.throws(()=>createReversalDraft(f.db,{entryId:entry.entryId,reversalDate:'2026-02-30',periodId:f.periodId,makerId:f.treasurerId,reason:'Synthetic invalid date'}),/real ISO calendar date/);
  assert.throws(()=>createReversalDraft(f.db,{entryId:entry.entryId,reversalDate:'2026-12-26',periodId:f.periodId,makerId:f.treasurerId,reason:'short'}),/at least 10 characters/);
  assert.equal(one(f.db,'SELECT COUNT(*) AS n FROM journal_entries').n,1);
 }finally{await f.close();}
});


test('SQLite rejects overlapping accounting periods even when bypassing the service layer',async()=>{
 const f=await fixture();try{
  assert.throws(()=>run(f.db,`INSERT INTO accounting_periods(period_key,start_on,end_on,created_by,created_at)
   VALUES('DIRECT_OVERLAP','2026-12-01','2027-04-01',?,'2026-12-25T00:00:00.000Z')`,f.treasurerId),/must not overlap/);
  assert.equal(one(f.db,"SELECT COUNT(*) AS n FROM accounting_periods WHERE period_key='DIRECT_OVERLAP'").n,0);
 }finally{await f.close();}
});


test('SQLite refuses to post a reversal whose lines do not exactly invert the original',async()=>{
 const f=await fixture();try{
  const original=createJournalDraft(f.db,{draft:receiptDraft('SYNTHETIC-ORIGINAL-FOR-DIRECT-REVERSAL'),periodId:f.periodId,makerId:f.secretaryId});
  postJournalDraft(f.db,{entryId:original.entryId,checkerId:f.treasurerId});
  const journal=one(f.db,'SELECT journal_no FROM journal_entries WHERE id=?',original.entryId);
  const reversal=run(f.db,`INSERT INTO journal_entries
   (journal_no,period_id,entry_date,description,source_type,source_ref,reversal_of_id,created_by,created_at)
   VALUES ('JRN/DIRECT-REVERSAL/1',?,'2026-12-26','Synthetic invalid reversal','JOURNAL_REVERSAL',?,?,?,'2026-12-26T00:00:00.000Z')`,
   f.periodId,journal.journal_no,original.entryId,f.treasurerId);
  run(f.db,`INSERT INTO journal_lines(entry_id,line_no,account_code,side,amount_paise,memo)
   VALUES (?,1,'BANK_MAIN','DEBIT',125050,'Wrong direction')`,reversal.lastId);
  run(f.db,`INSERT INTO journal_lines(entry_id,line_no,account_code,side,amount_paise,memo)
   VALUES (?,2,'MEMBER_ADVANCE','CREDIT',125050,'Wrong direction')`,reversal.lastId);
  assert.throws(()=>run(f.db,`UPDATE journal_entries SET status='POSTED',posted_by=?,posted_at='2026-12-26T00:01:00.000Z' WHERE id=?`,f.secretaryId,reversal.lastId),/exactly invert/);
  assert.equal(one(f.db,'SELECT status FROM journal_entries WHERE id=?',reversal.lastId).status,'DRAFT');
 }finally{await f.close();}
});
