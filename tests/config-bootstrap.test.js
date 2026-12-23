import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bootstrapConfig } from '../src/config-bootstrap.js';

test('bootstrap copies the initial society and rules configuration', async () => {
  const root = await mkdtemp(join(tmpdir(), 'hsms-config-bootstrap-'));
  const sourceDir = join(root, 'source');
  const targetDir = join(root, 'persistent', 'config');
  await mkdir(sourceDir);
  await writeFile(join(sourceDir, 'society.json'), '{"name":"Demo Society"}');
  await writeFile(join(sourceDir, 'rules.json'), '{"billing":{}}');
  try {
    const result = await bootstrapConfig({ sourceDir, targetDir });
    assert.deepEqual(result, { copied: ['society.json', 'rules.json'], preserved: [] });
    assert.equal(await readFile(join(targetDir, 'society.json'), 'utf8'), '{"name":"Demo Society"}');
    assert.equal(await readFile(join(targetDir, 'rules.json'), 'utf8'), '{"billing":{}}');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('bootstrap never overwrites customer configuration on later deploys', async () => {
  const root = await mkdtemp(join(tmpdir(), 'hsms-config-preserve-'));
  const sourceDir = join(root, 'source');
  const targetDir = join(root, 'persistent', 'config');
  await mkdir(sourceDir);
  await mkdir(targetDir, { recursive: true });
  await writeFile(join(sourceDir, 'society.json'), '{"name":"Repository Default"}');
  await writeFile(join(sourceDir, 'rules.json'), '{"billing":{}}');
  await writeFile(join(targetDir, 'society.json'), '{"name":"Customer Approved"}');
  try {
    const result = await bootstrapConfig({ sourceDir, targetDir });
    assert.deepEqual(result, { copied: ['rules.json'], preserved: ['society.json'] });
    assert.equal(await readFile(join(targetDir, 'society.json'), 'utf8'), '{"name":"Customer Approved"}');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
