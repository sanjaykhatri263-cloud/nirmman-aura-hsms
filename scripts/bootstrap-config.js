#!/usr/bin/env node
/** First-start config bootstrap for persistent production storage. */
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootstrapConfig } from '../src/config-bootstrap.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = resolve(root, 'config');
const targetDir = resolve(process.env.HSMS_CONFIG_DIR || sourceDir);
try {
  const result = await bootstrapConfig({ sourceDir, targetDir });
  process.stdout.write('HSMS configuration bootstrap complete.\n');
  for (const name of result.copied) process.stdout.write('INITIAL COPY: ' + name + '\n');
  for (const name of result.preserved) process.stdout.write('CUSTOMER CONFIG PRESERVED: ' + name + '\n');
} catch (error) {
  process.stderr.write('HSMS configuration bootstrap failed: ' + error.message + '\n');
  process.exitCode = 1;
}
