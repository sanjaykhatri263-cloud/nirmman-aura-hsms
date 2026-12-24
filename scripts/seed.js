#!/usr/bin/env node
/**
 * First-time setup of a society database. Creates the 150 flats (wings A, B and C, floors 1 to 5,
 * numbers 101 to 510), an optional chairman login, and the compliance calendar.
 * It refuses to run when flats already exist, so it cannot change a live database.
 *
 * Usage:
 *   npm run seed -- --chairman-name "Full name" --chairman-contact office@example.com
 *   npm run seed -- --chairman-name "Full name" --chairman-contact 9876543210
 *   npm run seed -- --demo      test server only: demo rates and a demo member
 *
 * Carpet areas start at 0. Enter each flat's carpet area before the first billing run.
 * Billing refuses to bill a flat with no area, so a missing figure cannot produce a silent zero charge.
 * No placeholder accounts are created, so no real phone number or inbox is ever contacted by mistake.
 */
import { createApp } from '../src/app.js';
import { appendAudit } from '../src/audit.js';
import { isValidIdentifier, normalizeIdentifier } from '../src/auth.js';
import { loadConfig } from '../src/config.js';
import { one, run, transaction } from '../src/db.js';
import { maskRecipient } from '../src/notify.js';
import { loadPrivateCommitteeRoster } from '../src/private-committee-roster.js';
import { syncComplianceCalendar } from '../src/ops.js';

const FLOORS = 5;
const FLATS_PER_FLOOR = 10;
const DEMO_RATES = [
  { code: 'MAINT', label: 'Maintenance (DEMO, per sq ft)', basis: 'SQFT', rate: 250 },
  { code: 'SINK', label: 'Sinking fund (DEMO)', basis: 'FLAT', rate: 30000 },
];

function option(name) {
  const i = process.argv.indexOf(name);
  if (i < 0) return null;
  const value = process.argv[i + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value`);
  return value.trim();
}

function main() {
  const demo = process.argv.includes('--demo');
  const chairmanName = option('--chairman-name');
  const chairmanRaw = option('--chairman-contact');
  if (Boolean(chairmanName) !== Boolean(chairmanRaw)) {
    throw new Error('Give both --chairman-name and --chairman-contact, or neither.');
  }
  let contact = null;
  if (chairmanRaw) {
    contact = normalizeIdentifier(chairmanRaw);
    if (!isValidIdentifier(contact)) {
      throw new Error('--chairman-contact must be an email address or a 10-digit mobile number.');
    }
  }

  const config = loadConfig();
  // Optional source roster must be supplied as a private file outside the repository.
  // Demo builds explicitly disable roster import and never read customer roster data.
  const sourceRoster = contact && !demo && !process.argv.includes('--no-source-roster')
    ? loadPrivateCommitteeRoster(process.env.HSMS_COMMITTEE_ROSTER_FILE, config.rootDir)
    : [];
  const app = createApp(config);
  try {
    const { db } = app.c;
    if (one(db, 'SELECT COUNT(*) AS n FROM flats').n > 0) {
      throw new Error('Flats already exist. Seeding only runs on an empty database, so nothing was changed.');
    }
    const wings = config.society.wings;
    const expected = wings.length * FLOORS * FLATS_PER_FLOOR;
    if (config.society.flats_expected !== expected) {
      console.warn(`config/society.json expects ${config.society.flats_expected} flats, but this seed creates ${expected}. Check the wings before go-live.`);
    }
    const now = new Date().toISOString();
    let initialChairmanId = null;

    transaction(db, () => {
      let flats = 0;
      for (const wing of wings) {
        for (let floor = 1; floor <= FLOORS; floor += 1) {
          for (let n = 1; n <= FLATS_PER_FLOOR; n += 1) {
            run(db, 'INSERT INTO flats (wing, number, floor, carpet_sqft) VALUES (?, ?, ?, 0)', wing, `${floor}${String(n).padStart(2, '0')}`, floor);
            flats += 1;
          }
        }
      }
      if (contact) {
        const isEmail = contact.includes('@');
        const chairman = run(
          db,
          'INSERT INTO users (name, email, phone, role, relation, flat_id, active, created_at) VALUES (?, ?, ?, ?, NULL, NULL, 1, ?)',
          chairmanName,
          isEmail ? contact : null,
          isEmail ? null : contact,
          'CHAIRMAN',
          now,
        );
        initialChairmanId = chairman.lastId;
      }
      if (demo) {
        for (const rate of DEMO_RATES) {
          run(
            db,
            'INSERT INTO charge_rates (code, effective_from, label, basis, rate_paise, gst_applicable, active) VALUES (?, ?, ?, ?, ?, 0, 1)',
            rate.code,
            '2026-04-01',
            rate.label,
            rate.basis,
            rate.rate,
          );
        }
        run(db, "UPDATE flats SET carpet_sqft = 512 WHERE wing = 'A' AND number = '304'");
        const flat = one(db, "SELECT id FROM flats WHERE wing = 'A' AND number = '304'");
        run(
          db,
          "INSERT INTO users (name, email, role, relation, flat_id, active, created_at) VALUES (?, ?, 'MEMBER', 'OWNER', ?, 1, ?)",
          'Demo Member (A-304)',
          'demo.member@example.invalid',
          flat.id,
          now,
        );
      }
      if (initialChairmanId && sourceRoster.length > 0) {
        for (const member of sourceRoster) {
          run(db, "INSERT INTO committee_roster(person_name,office_role,membership_kind,term_start,term_end,source_reference,note,review_status,created_by,created_at) VALUES(?,?,?,NULL,NULL,?,?, 'PENDING',?,?)",
            member.person_name, member.office_role, member.membership_kind, member.source_reference, member.note, initialChairmanId, now);
        }
        appendAudit(db, { actorId: initialChairmanId, action: 'COMMITTEE_ROSTER_SOURCE_IMPORTED', entity: 'committee_roster', payload: { count: sourceRoster.length, source: 'private external roster file' } });
      }
      appendAudit(db, { actorId: null, action: 'SEED', entity: 'system', payload: { flats, demo, chairman: Boolean(contact), committeeRosterImported: Boolean(initialChairmanId) } });
      console.log(`Created ${flats} flats in wings ${wings.join(', ')}. Carpet areas are 0 until you enter them.`);
    });

    if (contact) console.log(`Chairman login created for ${maskRecipient(contact)}. Sign in at ${config.publicUrl}/login.`);
    if (demo) console.log('Demo data added: DEMO rates, a demo member on flat A-304 and a source-transcribed pending committee roster. Do not use this database for the real society.');
    if (initialChairmanId && sourceRoster.length > 0) console.log(`Imported ${sourceRoster.length} private source-roster records as PENDING; no term dates or legal status have been assumed.`);
    const sync = syncComplianceCalendar(app.c);
    console.log(`Compliance calendar: ${sync.inserted} rows added for ${sync.fy}.`);
    if (!demo) console.log('Next: enter the monthly rates on the Billing page, then each flat\'s carpet area.');
  } finally {
    app.close();
  }
}

try {
  main();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
