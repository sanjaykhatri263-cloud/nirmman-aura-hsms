#!/usr/bin/env node
/** Read-only production configuration preflight. It never creates or changes society data. */
import { loadConfig } from '../src/config.js';
import { productionPreflight } from '../src/preflight.js';

try {
  const result = productionPreflight(loadConfig());
  process.stdout.write('NIRMMAN AURA HSMS — PRODUCTION CONFIGURATION PREFLIGHT\n');
  process.stdout.write(result.ready ? 'CONFIGURATION CHECK: PASS (not a production certification)\n' : 'CONFIGURATION CHECK: BLOCKED\n');
  for (const item of result.blockers) process.stdout.write('BLOCKER: ' + item + '\n');
  for (const item of result.warnings) process.stdout.write('WARNING: ' + item + '\n');
  process.exitCode = result.ready ? 0 : 1;
} catch (error) {
  process.stderr.write('PREFLIGHT COULD NOT RUN: ' + error.message + '\n');
  process.exitCode = 1;
}
