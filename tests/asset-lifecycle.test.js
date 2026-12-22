import test from 'node:test';
import assert from 'node:assert/strict';
import { assetLifecycleSnapshot } from '../src/asset-lifecycle.js';
import { run } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

test('asset lifecycle snapshot prioritises overdue service and uses only recorded trailing-year events', async () => {
  const dir = await makeTempDir('hsms-asset-lifecycle-');
  const db = openTestDb(dir);
  try {
    const { secretaryId } = seedSociety(db);
    const overdue = run(db, `INSERT INTO assets (name,category,next_service_on,status,created_at,updated_at)
      VALUES ('Lift A','LIFT','2026-12-01','ACTIVE','2025-01-01','2025-01-01')`).lastId;
    run(db, `INSERT INTO assets (name,category,next_service_on,status,created_at,updated_at)
      VALUES ('Pump B','PUMP','2027-01-10','ACTIVE','2025-01-01','2025-01-01')`);
    run(db, `INSERT INTO assets (name,category,status,created_at,updated_at)
      VALUES ('Fire Panel','FIRE','ACTIVE','2025-01-01','2025-01-01')`);
    run(db, `INSERT INTO assets (name,category,warranty_until,status,created_at,updated_at)
      VALUES ('DG Set','DG','2026-10-01','ACTIVE','2025-01-01','2025-01-01')`);
    run(db, `INSERT INTO asset_service_events
      (asset_id,service_on,service_type,cost_paise,downtime_hours,evidence_reference,recorded_by,created_at)
      VALUES (?, '2026-08-01','Quarterly AMC',125000,2.5,'DOC-SERVICE-001',?,'2026-08-01T00:00:00.000Z')`, overdue, secretaryId);
    run(db, `INSERT INTO asset_service_events
      (asset_id,service_on,service_type,cost_paise,downtime_hours,evidence_reference,recorded_by,created_at)
      VALUES (?, '2024-01-01','Old service',990000,9,'DOC-SERVICE-OLD',?,'2024-01-01T00:00:00.000Z')`, overdue, secretaryId);

    const snapshot = assetLifecycleSnapshot(db, '2026-12-22');
    assert.equal(snapshot.summary.assets, 4);
    assert.equal(snapshot.summary.overdue, 1);
    assert.equal(snapshot.summary.due30, 1);
    assert.equal(snapshot.summary.unscheduled, 2);
    assert.equal(snapshot.summary.warrantyExpired, 1);
    assert.equal(snapshot.summary.serviceSpend12m, 125000);
    assert.equal(snapshot.summary.downtime12m, 2.5);
    assert.equal(snapshot.rows[0].id, overdue);
    assert.equal(snapshot.rows[0].event_count, 2);
  } finally {
    db.close();
  }
});

test('asset service history schema enforces evidence and non-negative cost', async () => {
  const dir = await makeTempDir('hsms-asset-lifecycle-schema-');
  const db = openTestDb(dir);
  try {
    const { secretaryId } = seedSociety(db);
    const assetId = run(db, `INSERT INTO assets (name,category,created_at,updated_at)
      VALUES ('Lift C','LIFT','2026-01-01','2026-01-01')`).lastId;
    assert.throws(() => run(db, `INSERT INTO asset_service_events
      (asset_id,service_on,service_type,cost_paise,evidence_reference,recorded_by,created_at)
      VALUES (?, '2026-01-01','Inspection',-1,'DOC-1',?,'2026-01-01')`, assetId, secretaryId));
    assert.throws(() => run(db, `INSERT INTO asset_service_events
      (asset_id,service_on,service_type,cost_paise,evidence_reference,recorded_by,created_at)
      VALUES (?, '2026-01-01','Inspection',100,'',?,'2026-01-01')`, assetId, secretaryId));
  } finally {
    db.close();
  }
});


test('maintenance outlook projects interval dates and prices only assets with two positive cost records', async () => {
  const dir = await makeTempDir('hsms-maintenance-outlook-');
  const db = openTestDb(dir);
  try {
    const { secretaryId } = seedSociety(db);
    const priced = run(db, `INSERT INTO assets
      (name,category,service_interval_months,next_service_on,status,created_at,updated_at)
      VALUES ('Lift Outlook','LIFT',6,'2026-12-30','ACTIVE','2025-01-01','2025-01-01')`).lastId;
    const unpriced = run(db, `INSERT INTO assets
      (name,category,service_interval_months,next_service_on,status,created_at,updated_at)
      VALUES ('Pump Outlook','PUMP',12,'2027-03-01','ACTIVE','2025-01-01','2025-01-01')`).lastId;
    for (const [date,cost] of [['2026-04-01',10000],['2026-10-01',20000]]) {
      run(db, `INSERT INTO asset_service_events
        (asset_id,service_on,service_type,cost_paise,evidence_reference,recorded_by,created_at)
        VALUES (?,?,'AMC',?, 'DOC-OUTLOOK',?,'2026-10-01T00:00:00.000Z')`, priced, date, cost, secretaryId);
    }
    run(db, `INSERT INTO asset_service_events
      (asset_id,service_on,service_type,cost_paise,evidence_reference,recorded_by,created_at)
      VALUES (?, '2026-10-01','Inspection',5000,'DOC-OUTLOOK-2',?,'2026-10-01T00:00:00.000Z')`, unpriced, secretaryId);

    const snapshot = assetLifecycleSnapshot(db, '2026-12-22');
    const forecast = snapshot.forecasts.find(x => x.assetId === priced);
    const noCost = snapshot.forecasts.find(x => x.assetId === unpriced);
    assert.deepEqual(forecast.dueDates, ['2026-12-30','2027-06-30','2027-12-30']);
    assert.equal(forecast.eventCount, 2);
    assert.equal(forecast.averageCostPaise, 15000);
    assert.equal(forecast.estimatedCostPaise, 45000);
    assert.equal(forecast.confidence, 'LIMITED HISTORY');
    assert.equal(noCost.estimatedCostPaise, null);
    assert.equal(noCost.confidence, 'INSUFFICIENT HISTORY');
    assert.equal(snapshot.summary.forecastEvents12m, 4);
    assert.equal(snapshot.summary.forecastEstimatedPaise, 45000);
    assert.equal(snapshot.summary.forecastableAssets, 1);
    assert.equal(snapshot.summary.unpricedForecasts, 1);
  } finally {
    db.close();
  }
});
