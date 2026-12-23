import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { can, createSession, loadSession, POLICY } from '../src/auth.js';
import { one, run } from '../src/db.js';
import { canRespondToGateAlert, gateDayWindow, gateEntryBody, gateNotificationTarget } from '../src/gate.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

const dir=await makeTempDir('clearblock-gate-');
const db=openTestDb(dir);
const ids=seedSociety(db);
after(()=>db.close());

test('gate operator receives only the gate session role and deactivation removes it',()=>{
 const op=run(db,"INSERT INTO users (name,phone,email,role,active,created_at) VALUES ('Gate Operator','9000000003','gate@example.test','MEMBER',1,?)",new Date().toISOString());
 run(db,'INSERT INTO gate_operators (user_id,gate_label,created_by,created_at) VALUES (?,?,?,?)',op.lastId,'Main Gate',ids.secretaryId,new Date().toISOString());
 const session=createSession(db,op.lastId,Date.now());
 assert.equal(loadSession(db,session.token,Date.now()).user.role,'GATE');
 run(db,'UPDATE gate_operators SET active=0,deactivated_by=?,deactivated_at=? WHERE user_id=?',ids.secretaryId,new Date().toISOString(),op.lastId);
 assert.equal(loadSession(db,session.token,Date.now()).user.role,'MEMBER');
});

test('gate history is append-only at the database boundary',()=>{
 const visit=run(db,"INSERT INTO gate_visits (visit_ref,category,provider,person_name,flat_id,status,created_by,created_at,updated_at) VALUES ('CBG-TEST-00001','VISITOR','','Sample Visitor',?,'AWAITING_MEMBER',?,?,?)",ids.flatId,ids.secretaryId,new Date().toISOString(),new Date().toISOString());
 const event=run(db,"INSERT INTO gate_visit_events (visit_id,event_type,actor_id,note,created_at) VALUES (?,'REQUESTED',?,'Requested',?)",visit.lastId,ids.secretaryId,new Date().toISOString());
 assert.throws(()=>run(db,"UPDATE gate_visit_events SET note='Changed' WHERE id=?",event.lastId),/append-only/);
 assert.throws(()=>run(db,"DELETE FROM gate_visit_events WHERE id=?",event.lastId),/append-only/);
 assert.equal(one(db,'SELECT note FROM gate_visit_events WHERE id=?',event.lastId).note,'Requested');
});

test('gate notification respects configured provider channel and has safe fallback',()=>{
 assert.deepEqual(gateNotificationTarget('webhook',{phone:'9000000002',email:'member@example.test'}),{channel:'whatsapp',to:'9000000002'});
 assert.deepEqual(gateNotificationTarget('resend',{phone:'9000000002',email:'member@example.test'}),{channel:'email',to:'member@example.test'});
 assert.equal(gateNotificationTarget('resend',{phone:'9000000002',email:''}),null);
 assert.equal(gateNotificationTarget('console',{phone:'9000000002',email:'member@example.test'}),null);
});

test('any active flat-linked resident role can respond, but gate-only or unlinked accounts cannot',()=>{
 assert.equal(canRespondToGateAlert({id:1,role:'MEMBER',flat_id:ids.flatId}),true);
 assert.equal(canRespondToGateAlert({id:2,role:'CHAIRMAN',flat_id:ids.flatId}),true);
 assert.equal(canRespondToGateAlert({id:3,role:'TREASURER',flat_id:ids.flatId}),true);
 assert.equal(canRespondToGateAlert({id:4,role:'GATE',flat_id:ids.flatId}),false);
 assert.equal(canRespondToGateAlert({id:5,role:'MEMBER',flat_id:null}),false);
});

test('Gate daily register uses the India-local calendar day across UTC midnight',()=>{
 const window=gateDayWindow(new Date('2026-12-23T18:45:00.000Z'));
 assert.deepEqual(window,{date:'2026-12-24',start:'2026-12-23T18:30:00.000Z',end:'2026-12-24T18:30:00.000Z'});
});


test('Gate role is confined to gate operations and cannot cross into society administration or finance',()=>{
 const gate={id:99,role:'GATE',flat_id:null};
 for(const action of ['gate.view','gate.manage']) assert.equal(can(gate,action),true,`${action} should be available to Gate`);
 for(const action of Object.keys(POLICY).filter(action=>!['gate.view','gate.manage'].includes(action))) {
  assert.equal(can(gate,action),false,`${action} must remain unavailable to Gate`);
 }
});

test('New arrival form renders real fields instead of escaped HTML source',()=>{
 const markup=String(gateEntryBody([{id:7,wing:'A',number:'304'}]));
 assert.match(markup,/<select id="f-category" name="category" required>/);
 assert.ok(markup.includes('<option value="FOOD_DELIVERY"') && markup.includes('Food delivery / जेवण'));
 assert.match(markup,/<select id="f-provider" name="provider"\s*>/);
 assert.ok(markup.includes('<option value="Zomato"') && markup.includes('>Zomato</option>'));
 assert.ok(markup.includes('<option value="7"') && markup.includes('A · 304</option>'));
 assert.ok(markup.includes('gate-partner-strip') && markup.includes('gate-brand-swiggy') && markup.includes('gate-brand-zomato'));
 assert.match(markup,/<input id="f-person_name"/);
 assert.match(markup,/Never ask for or record delivery OTP/);
 assert.doesNotMatch(markup,/&lt;select|&lt;label/);
});
