import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, POLICY } from '../src/auth.js';

const user = (role) => ({ id: 7, role });

test('role policy is immutable at both map and role-list levels', () => {
  assert.equal(Object.isFrozen(POLICY), true);
  for (const roles of Object.values(POLICY)) assert.equal(Object.isFrozen(roles), true);
  assert.throws(() => { POLICY['admin.view'].push('MEMBER'); }, TypeError);
  assert.throws(() => { POLICY['member.admin'] = ['MEMBER']; }, TypeError);
});

test('unknown roles and unknown permissions fail closed', () => {
  for (const role of ['MEMBER', 'GATE', 'UNKNOWN', '', null]) {
    assert.equal(can(user(role), 'not.a.real.permission'), false);
  }
  assert.equal(can(null, 'admin.view'), false);
  assert.equal(can(user('UNKNOWN'), 'admin.view'), false);
});

test('sensitive role boundaries remain explicit and least-privilege', () => {
  assert.equal(can(user('GATE'), 'gate.view'), true);
  assert.equal(can(user('GATE'), 'gate.manage'), true);
  assert.equal(can(user('GATE'), 'gate.configure'), false);
  assert.equal(can(user('AUDITOR'), 'audit.view'), true);
  assert.equal(can(user('AUDITOR'), 'audit.verify'), true);
  assert.equal(can(user('AUDITOR'), 'payment.record'), false);
  assert.equal(can(user('AUDITOR'), 'voucher.manage'), false);
  assert.equal(can(user('TREASURER'), 'payment.record'), true);
  assert.equal(can(user('TREASURER'), 'financial.close.reopen'), false);
  assert.equal(can(user('CHAIRMAN'), 'financial.close.reopen'), true);
  assert.equal(can(user('MEMBER'), 'admin.view'), false);
});

test('every declared permission has a non-empty list of known application roles', () => {
  const roles = new Set(['CHAIRMAN', 'SECRETARY', 'TREASURER', 'AUDITOR', 'GATE']);
  assert.ok(Object.keys(POLICY).length >= 30);
  for (const [permission, allowed] of Object.entries(POLICY)) {
    assert.match(permission, /^[a-z]+(?:[._][a-z]+)+$/);
    assert.ok(Array.isArray(allowed) && allowed.length > 0, permission);
    assert.equal(new Set(allowed).size, allowed.length, permission + ' has duplicate roles');
    for (const role of allowed) assert.ok(roles.has(role), permission + ' has unknown role ' + role);
  }
});
