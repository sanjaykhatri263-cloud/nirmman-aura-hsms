import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDecisionScenarios } from '../src/decision-scenario-studio.js';

const options={
  repair:{upfrontPaise:1000000,annualRecurringPaise:300000,downtimeHoursPerYear:20,impactPerHourPaise:5000},
  replace:{upfrontPaise:2500000,annualRecurringPaise:100000,downtimeHoursPerYear:5,impactPerHourPaise:5000},
  defer:{upfrontPaise:200000,annualRecurringPaise:500000,downtimeHoursPerYear:40,impactPerHourPaise:5000}
};

test('scenario totals separate one-time, recurring and downtime cost over the selected horizon',()=>{
  const result=calculateDecisionScenarios({options,horizonYears:3,uncertaintyPct:10});
  const repair=result.results.find(x=>x.key==='repair');
  assert.equal(repair.breakdown.upfrontPaise,1000000);
  assert.equal(repair.breakdown.recurringPaise,900000);
  assert.equal(repair.breakdown.downtimePaise,300000);
  assert.equal(repair.totalPaise,2200000);
  assert.equal(repair.lowPaise,2080000);
  assert.equal(repair.highPaise,2320000);
  assert.equal(result.comparable,true);
});

test('missing alternatives remain incomplete and suppress a portfolio winner',()=>{
  const partial={...options,replace:null};
  const result=calculateDecisionScenarios({options:partial,horizonYears:5,uncertaintyPct:0});
  assert.equal(result.comparable,false);
  assert.deepEqual(result.lowestOptionKeys,[]);
  assert.equal(result.results.find(x=>x.key==='replace').totalPaise,null);
});

test('exact ties are preserved rather than arbitrarily selecting a winner',()=>{
  const tied={...options,
    defer:{...options.defer,upfrontPaise:3000000},
    repair:{...options.repair,upfrontPaise:1000000},
    replace:{...options.replace,upfrontPaise:1000000,annualRecurringPaise:300000,downtimeHoursPerYear:20}
  };
  const result=calculateDecisionScenarios({options:tied,horizonYears:1,uncertaintyPct:0});
  assert.deepEqual(result.lowestOptionKeys,['repair','replace']);
});

test('rejects unsafe horizons, negative inputs and invalid uncertainty',()=>{
  assert.throws(()=>calculateDecisionScenarios({options,horizonYears:2,uncertaintyPct:0}),/horizon/);
  assert.throws(()=>calculateDecisionScenarios({options:{...options,repair:{...options.repair,upfrontPaise:-1}},horizonYears:3,uncertaintyPct:0}),/cannot be negative/);
  assert.throws(()=>calculateDecisionScenarios({options,horizonYears:3,uncertaintyPct:51}),/Uncertainty/);
});

test('overflow is rejected rather than silently losing precision',()=>{
  const huge={...options,repair:{upfrontPaise:Number.MAX_SAFE_INTEGER,annualRecurringPaise:0,downtimeHoursPerYear:1,impactPerHourPaise:1}};
  assert.throws(()=>calculateDecisionScenarios({options:huge,horizonYears:10,uncertaintyPct:0}),/safe calculation range/);
});
