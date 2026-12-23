import assert from "node:assert/strict";
import { afterEach,test } from "node:test";
import { openDatabase,migrate,run } from "../src/db.js";
import { committeeRosterSnapshot } from "../src/committee-directory.js";
let db;
afterEach(()=>{if(db){db.close();db=null;}});
function setup(){db=openDatabase(":memory:");migrate(db);const a=run(db,"INSERT INTO users(name,role,active,created_at) VALUES(\"Maker\",\"SECRETARY\",1,\"2026-01-01\")").lastId;const b=run(db,"INSERT INTO users(name,role,active,created_at) VALUES(\"Reviewer\",\"CHAIRMAN\",1,\"2026-01-01\")").lastId;return {a,b};}
function insert(a,b,status,name,start,end=null){return run(db,"INSERT INTO committee_roster(person_name,office_role,membership_kind,term_start,term_end,source_reference,note,review_status,created_by,created_at,verified_by,verified_at) VALUES(?,?,?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",name,"COMMITTEE_MEMBER","ELECTED_MEMBER",start,end,"AGM-RES-2026","Appointment evidence checked in fixture",status,a,"2026-01-01",status==="PENDING"?null:b,status==="PENDING"?null:"2026-01-02");}
test("only independently verified records within the term count as current",()=>{const {a,b}=setup();insert(a,b,"VERIFIED","Current member","2026-01-01","2027-03-31");insert(a,b,"PENDING","Awaiting review","2026-01-01");insert(a,b,"VERIFIED","Expired member","2024-01-01","2025-12-31");const s=committeeRosterSnapshot(db,"2026-12-23");assert.equal(s.current.length,1);assert.equal(s.pending.length,1);assert.equal(s.rows.length,3);});
test("a pending record is never counted as a confirmed committee member",()=>{const {a}=setup();insert(a,null,"PENDING","Not confirmed","2026-04-01");const s=committeeRosterSnapshot(db,"2026-12-23");assert.equal(s.current.length,0);assert.equal(s.pending.length,1);});
test("schema prevents self-verification at database level",()=>{const {a}=setup();assert.throws(()=>insert(a,a,"VERIFIED","Self verified","2026-01-01"),/CHECK constraint failed/);});