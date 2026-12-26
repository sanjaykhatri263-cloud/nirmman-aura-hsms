import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bankMatchingCloseStatus } from '../src/financial-close.js';

test('bank matching close control passes only when every line is matched and every statement period is independently reviewed',()=>{
  assert.equal(bankMatchingCloseStatus({
    lineCount:12,unmatchedCount:0,periodCount:2,unreviewedPeriodCount:0,unperiodedLineCount:0,
  }),'PASS');
});

test('bank matching close control remains an exception when any line is unmatched',()=>{
  assert.equal(bankMatchingCloseStatus({
    lineCount:12,unmatchedCount:1,periodCount:2,unreviewedPeriodCount:0,unperiodedLineCount:0,
  }),'EXCEPTION');
});

test('bank matching close control cannot pass when statement periods have not been independently reviewed',()=>{
  assert.equal(bankMatchingCloseStatus({
    lineCount:12,unmatchedCount:0,periodCount:2,unreviewedPeriodCount:1,unperiodedLineCount:0,
  }),'EXCEPTION');
});

test('bank matching close control cannot pass when imported lines fall outside recorded statement periods',()=>{
  assert.equal(bankMatchingCloseStatus({
    lineCount:12,unmatchedCount:0,periodCount:1,unreviewedPeriodCount:0,unperiodedLineCount:2,
  }),'EXCEPTION');
});

test('bank matching close control cannot pass when imported lines have no recorded balance period',()=>{
  assert.equal(bankMatchingCloseStatus({
    lineCount:12,unmatchedCount:0,periodCount:0,unreviewedPeriodCount:0,unperiodedLineCount:0,
  }),'EXCEPTION');
});

test('bank matching close control is not started when no statement evidence exists',()=>{
  assert.equal(bankMatchingCloseStatus({
    lineCount:0,unmatchedCount:0,periodCount:0,unreviewedPeriodCount:0,unperiodedLineCount:0,
  }),'NOT_STARTED');
});

test('bank matching close control rejects impossible count inputs',()=>{
  for(const counts of [
    {lineCount:-1,unmatchedCount:0,periodCount:0,unreviewedPeriodCount:0},
    {lineCount:2,unmatchedCount:3,periodCount:1,unreviewedPeriodCount:0},
    {lineCount:2,unmatchedCount:0,periodCount:1,unreviewedPeriodCount:2},
    {lineCount:1.5,unmatchedCount:0,periodCount:1,unreviewedPeriodCount:0},
  ]) assert.throws(()=>bankMatchingCloseStatus(counts),/Invalid bank reconciliation control counts/);
});
