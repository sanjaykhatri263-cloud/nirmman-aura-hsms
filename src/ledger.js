import { appendAudit } from './audit.js';
import { isIsoDate } from './dates.js';
import { many, nextCounter, one, run, transaction } from './db.js';
import { assertJournalDraftBalanced } from './accounting-core.js';

const ACCOUNT_TYPES = Object.freeze(['ASSET','LIABILITY','EQUITY','INCOME','EXPENSE']);
const CODE = /^[A-Z][A-Z0-9_-]{1,31}$/;

function requiredText(value,label,max) {
  const clean=typeof value==='string'?value.trim():'';
  if(!clean||clean.length>max) throw new TypeError(label+' is required and must be at most '+max+' characters');
  return clean;
}
function assertOpenPeriod(db,periodId,entryDate) {
  const period=one(db,'SELECT * FROM accounting_periods WHERE id=?',periodId);
  if(!period) throw new Error('Accounting period not found');
  if(period.status!=='OPEN') throw new Error('Accounting period is locked');
  if(entryDate&&(entryDate<period.start_on||entryDate>period.end_on)) throw new Error('Journal date is outside the accounting period');
  return period;
}

/** Create an account master record. No society-specific chart is seeded by this foundation. */
export function createLedgerAccount(db,{accountCode,accountName,accountType,parentCode=null,isControl=false,actorId,now=new Date()}) {
  const code=requiredText(accountCode,'Account code',32).toUpperCase();
  const name=requiredText(accountName,'Account name',120);
  if(!CODE.test(code)) throw new TypeError('Account code must be a stable uppercase identifier');
  if(!ACCOUNT_TYPES.includes(accountType)) throw new TypeError('Unsupported account type');
  if(parentCode!==null&&!CODE.test(parentCode)) throw new TypeError('Invalid parent account code');
  return transaction(db,()=>{
    if(parentCode&&!one(db,'SELECT account_code FROM ledger_accounts WHERE account_code=? AND active=1',parentCode)) throw new Error('Parent account is missing or inactive');
    const result=run(db,'INSERT INTO ledger_accounts (account_code,account_name,account_type,parent_code,is_control,created_by,created_at) VALUES (?,?,?,?,?,?,?)',code,name,accountType,parentCode,isControl?1:0,actorId,now.toISOString());
    appendAudit(db,{actorId,action:'LEDGER_ACCOUNT_CREATED',entity:'ledger_accounts',entityId:code,payload:{accountName:name,accountType,parentCode,isControl:Boolean(isControl)}});
    return {accountCode:code,id:result.lastId};
  });
}

/** Create a non-overlapping accounting period. Boundaries are supplied, never inferred. */
export function createAccountingPeriod(db,{periodKey,startOn,endOn,actorId,now=new Date()}) {
  const key=requiredText(periodKey,'Period key',32);
  if(!/^[A-Z0-9_-]{2,32}$/.test(key)) throw new TypeError('Period key must be a stable uppercase identifier');
  if(!isIsoDate(startOn)||!isIsoDate(endOn)||endOn<startOn) throw new TypeError('Choose a valid inclusive period date range');
  return transaction(db,()=>{
    const overlap=one(db,'SELECT id,period_key FROM accounting_periods WHERE start_on<=? AND end_on>=? LIMIT 1',endOn,startOn);
    if(overlap) throw new Error('Accounting period overlaps '+overlap.period_key);
    const result=run(db,'INSERT INTO accounting_periods (period_key,start_on,end_on,created_by,created_at) VALUES (?,?,?,?,?)',key,startOn,endOn,actorId,now.toISOString());
    appendAudit(db,{actorId,action:'ACCOUNTING_PERIOD_CREATED',entity:'accounting_periods',entityId:result.lastId,payload:{periodKey:key,startOn,endOn}});
    return {periodId:result.lastId,periodKey:key};
  });
}

/** Lock a period only after all drafts are resolved and a different officer reviews the close. */
export function lockAccountingPeriod(db,{periodId,actorId,note,now=new Date()}) {
  const reason=requiredText(note,'Lock note',500);
  if(reason.length<10) throw new TypeError('Lock note must contain at least 10 characters');
  return transaction(db,()=>{
    const period=one(db,'SELECT * FROM accounting_periods WHERE id=?',periodId);
    if(!period) throw new Error('Accounting period not found');
    if(period.status!=='OPEN') throw new Error('Accounting period is already locked');
    if(period.created_by===actorId) throw new Error('The period creator cannot independently lock it');
    const drafts=one(db,"SELECT COUNT(*) AS count FROM journal_entries WHERE period_id=? AND status='DRAFT'",periodId).count;
    if(drafts) throw new Error('Resolve all draft journals before locking this period');
    const changed=run(db,"UPDATE accounting_periods SET status='LOCKED',locked_by=?,locked_at=?,lock_note=? WHERE id=? AND status='OPEN'",actorId,now.toISOString(),reason,periodId);
    if(changed.changes!==1) throw new Error('Accounting period changed during lock; reload and retry');
    appendAudit(db,{actorId,action:'ACCOUNTING_PERIOD_LOCKED',entity:'accounting_periods',entityId:periodId,payload:{periodKey:period.period_key,note:reason}});
    return {periodId,status:'LOCKED'};
  });
}

/** Store a validated draft. This operation does not post or choose a business treatment. */
export function createJournalDraft(db,{draft,periodId,makerId,reversalOfId=null,now=new Date()}) {
  const clean=assertJournalDraftBalanced(draft);
  if (reversalOfId !== null && (!Number.isSafeInteger(reversalOfId) || reversalOfId < 1)) throw new TypeError('reversalOfId must be a positive safe integer');
  if (clean.sourceType === 'JOURNAL_REVERSAL' && reversalOfId === null) throw new Error('JOURNAL_REVERSAL entries must be created through the reversal workflow');
  if (reversalOfId !== null && clean.sourceType !== 'JOURNAL_REVERSAL') throw new Error('Only JOURNAL_REVERSAL entries may reference an original journal');
  return transaction(db,()=>{
    const period=assertOpenPeriod(db,periodId,clean.entryDate);
    for(const line of clean.lines) if(!one(db,'SELECT account_code FROM ledger_accounts WHERE account_code=? AND active=1',line.accountCode)) throw new Error('Account is missing or inactive: '+line.accountCode);
    if(reversalOfId!==null){
      const original=one(db,"SELECT * FROM journal_entries WHERE id=? AND status='POSTED'",reversalOfId);
      if(!original) throw new Error('Only a posted journal can be reversed');
      if(one(db,'SELECT id FROM journal_entries WHERE reversal_of_id=?',reversalOfId)) throw new Error('This journal already has a reversal');
      if(clean.sourceType!=='JOURNAL_REVERSAL'||clean.sourceRef!==original.journal_no) throw new Error('Reversal source must identify the original journal');
      const originalLines=many(db,'SELECT account_code,side,amount_paise FROM journal_lines WHERE entry_id=? ORDER BY line_no',reversalOfId);
      const expected=originalLines.map(x=>({accountCode:x.account_code,side:x.side==='DEBIT'?'CREDIT':'DEBIT',amountPaise:x.amount_paise}));
      const actual=clean.lines.map(x=>({accountCode:x.accountCode,side:x.side,amountPaise:x.amountPaise})).sort((a,b)=>a.accountCode.localeCompare(b.accountCode));
      expected.sort((a,b)=>a.accountCode.localeCompare(b.accountCode));
      if(JSON.stringify(actual)!==JSON.stringify(expected)) throw new Error('Reversal lines must exactly invert the original journal');
    }
    // The caller-supplied period key is authoritative; do not infer an April-start financial year.
    const journalNo='JRN/'+period.period_key+'/'+String(nextCounter(db,'JRN:'+period.period_key)).padStart(5,'0');
    const entry=run(db,'INSERT INTO journal_entries (journal_no,period_id,entry_date,description,source_type,source_ref,reversal_of_id,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)',journalNo,period.id,clean.entryDate,clean.description,clean.sourceType,clean.sourceRef,reversalOfId,makerId,now.toISOString());
    clean.lines.forEach((line,index)=>run(db,'INSERT INTO journal_lines (entry_id,line_no,account_code,side,amount_paise,memo) VALUES (?,?,?,?,?,?)',entry.lastId,index+1,line.accountCode,line.side,line.amountPaise,line.memo));
    appendAudit(db,{actorId:makerId,action:'JOURNAL_DRAFT_CREATED',entity:'journal_entries',entityId:entry.lastId,payload:{journalNo,periodKey:period.period_key,sourceType:clean.sourceType,sourceRef:clean.sourceRef,debitPaise:clean.debitPaise,creditPaise:clean.creditPaise,reversalOfId}});
    return {entryId:entry.lastId,journalNo,status:'DRAFT'};
  });
}

/** Post a draft only after a different officer checks it. Posted data is immutable. */
export function postJournalDraft(db,{entryId,checkerId,now=new Date()}) {
  return transaction(db,()=>{
    const entry=one(db,'SELECT * FROM journal_entries WHERE id=?',entryId);
    if(!entry) throw new Error('Journal entry not found');
    if(entry.status!=='DRAFT') throw new Error('Journal entry is not a draft');
    if(entry.created_by===checkerId) throw new Error('The journal maker cannot post their own entry');
    assertOpenPeriod(db,entry.period_id,entry.entry_date);
    const lines=many(db,'SELECT account_code,side,amount_paise,memo FROM journal_lines WHERE entry_id=? ORDER BY line_no',entryId);
    const clean=assertJournalDraftBalanced({entryDate:entry.entry_date,description:entry.description,sourceType:entry.source_type,sourceRef:entry.source_ref,currency:'INR',lines:lines.map(x=>({accountCode:x.account_code,side:x.side,amountPaise:x.amount_paise,memo:x.memo}))});
    for(const line of clean.lines) if(!one(db,'SELECT account_code FROM ledger_accounts WHERE account_code=? AND active=1',line.accountCode)) throw new Error('Account is missing or inactive: '+line.accountCode);
    const changed=run(db,"UPDATE journal_entries SET status='POSTED',posted_by=?,posted_at=? WHERE id=? AND status='DRAFT'",checkerId,now.toISOString(),entryId);
    if(changed.changes!==1) throw new Error('Journal changed during posting; reload and retry');
    appendAudit(db,{actorId:checkerId,action:'JOURNAL_POSTED',entity:'journal_entries',entityId:entryId,payload:{journalNo:entry.journal_no,debitPaise:clean.debitPaise,creditPaise:clean.creditPaise,sourceType:entry.source_type,sourceRef:entry.source_ref}});
    return {entryId,journalNo:entry.journal_no,status:'POSTED',debitPaise:clean.debitPaise,creditPaise:clean.creditPaise};
  });
}

/** Create an exact opposite draft. Posting it is a separate maker-checker action. */
export function createReversalDraft(db,{entryId,reversalDate,periodId,makerId,reason,now=new Date()}) {
  if (!isIsoDate(reversalDate)) throw new TypeError('reversalDate must be a real ISO calendar date');
  const original=one(db,"SELECT * FROM journal_entries WHERE id=? AND status='POSTED'",entryId);
  if(!original) throw new Error('Only a posted journal can be reversed');
  const note=requiredText(reason,'Reversal reason',500);
  if(note.length<10) throw new TypeError('Reversal reason must contain at least 10 characters');
  const lines=many(db,'SELECT account_code,side,amount_paise,memo FROM journal_lines WHERE entry_id=? ORDER BY line_no',entryId)
    .map(x=>({accountCode:x.account_code,side:x.side==='DEBIT'?'CREDIT':'DEBIT',amountPaise:x.amount_paise,memo:'Reversal: '+(x.memo||note).slice(0,180)}));
  return createJournalDraft(db,{periodId,makerId,reversalOfId:entryId,now,draft:{
    entryDate:reversalDate,description:'Reversal of '+original.journal_no+': '+note,sourceType:'JOURNAL_REVERSAL',sourceRef:original.journal_no,currency:'INR',lines,
  }});
}

/** Trial balance is derived only from posted journal lines; drafts never enter financial totals. */
export function trialBalance(db,{fromOn=null,toOn=null}={}) {
  if(fromOn!==null&&!isIsoDate(fromOn)) throw new TypeError('fromOn must be a real ISO date');
  if(toOn!==null&&!isIsoDate(toOn)) throw new TypeError('toOn must be a real ISO date');
  if(fromOn&&toOn&&toOn<fromOn) throw new TypeError('toOn cannot precede fromOn');
  const rows=many(db,'SELECT account_code,account_name,account_type FROM ledger_accounts ORDER BY account_code')
    .map(account=>({...account,debit:0n,credit:0n}));
  const byCode=new Map(rows.map(row=>[row.account_code,row]));
  const posted=many(db,`SELECT j.account_code,j.side,CAST(j.amount_paise AS TEXT) AS amount_text
    FROM journal_lines j JOIN journal_entries e ON e.id=j.entry_id
    WHERE e.status='POSTED' AND (? IS NULL OR e.entry_date>=?) AND (? IS NULL OR e.entry_date<=?)
    ORDER BY j.id`,fromOn,fromOn,toOn,toOn);
  let totalDebit=0n;
  let totalCredit=0n;
  for(const line of posted){
    const row=byCode.get(line.account_code);
    if(!row) throw new Error('Posted journal references a missing ledger account: '+line.account_code);
    const amount=BigInt(line.amount_text);
    if(line.side==='DEBIT'){row.debit+=amount;totalDebit+=amount;}
    else if(line.side==='CREDIT'){row.credit+=amount;totalCredit+=amount;}
    else throw new Error('Posted journal contains an invalid debit/credit side');
  }
  const max=BigInt(Number.MAX_SAFE_INTEGER);
  const safeNumber=(value,label)=>{
    if(value>max||value< -max) throw new RangeError(label+' exceeds JavaScript safe-integer paise range');
    return Number(value);
  };
  const resultRows=rows.map(row=>({
    account_code:row.account_code,account_name:row.account_name,account_type:row.account_type,
    debit_paise:safeNumber(row.debit,'Account debit balance'),credit_paise:safeNumber(row.credit,'Account credit balance'),
  }));
  const totalDebitPaise=safeNumber(totalDebit,'Trial-balance debit total');
  const totalCreditPaise=safeNumber(totalCredit,'Trial-balance credit total');
  const differencePaise=safeNumber(totalDebit-totalCredit,'Trial-balance difference');
  return {rows:resultRows,totalDebitPaise,totalCreditPaise,differencePaise,balanced:totalDebitPaise===totalCreditPaise};
}

export { ACCOUNT_TYPES };
