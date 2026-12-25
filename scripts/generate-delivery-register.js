import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'project', 'steps.yml');
const OUTPUT = join(ROOT, 'docs', 'DELIVERY-REGISTER.md');
const ALLOWED_DISPOSITIONS = new Set(['pilot', 'defer', 'decision', 'scope_review']);
const ALLOWED_GRADES = new Set(['pilot', 'world']);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.trim().length > 0;
const isTextList = value => Array.isArray(value) && value.length > 0 && value.every(isText);

export function validateRegister(data) {
  const errors = [];
  if (!isRecord(data)) return ['Register source must be an object.'];

  if (data.schema !== 'clearblock-delivery-register/v1') errors.push('Unsupported register schema.');
  if (!isText(data.product)) errors.push('Product must be non-empty text.');
  if (!isText(data.initial_society)) errors.push('Initial society must be non-empty text.');

  const statusPolicy = data.status_policy;
  if (!isRecord(statusPolicy)) {
    errors.push('Status policy must be an object.');
  } else {
    if (!isTextList(statusPolicy.verified_done_requires)) errors.push('Status policy requires a non-empty list of evidence requirements.');
    if (typeof statusPolicy.author_claims_are_evidence !== 'boolean') errors.push('Status policy author_claims_are_evidence must be boolean.');
    if (typeof statusPolicy.production_release_requires_human_approval !== 'boolean') errors.push('Status policy production_release_requires_human_approval must be boolean.');
  }

  const pilotPolicy = data.pilot_policy;
  if (!isRecord(pilotPolicy)) {
    errors.push('Pilot policy must be an object.');
  } else {
    for (const key of ['target_split', 'note', 'pilot_grade_definition', 'world_grade_definition', 'payments', 'gate_access', 'restore', 'ai', 'data']) {
      if (!isText(pilotPolicy[key])) errors.push('Pilot policy ' + key + ' must be non-empty text.');
    }
    if (!isTextList(pilotPolicy.world_grade_domains)) errors.push('Pilot policy world_grade_domains must be a non-empty text list.');
  }

  const controls = data.delivery_system_head?.items;
  const expectedControls = Array.from({ length: 10 }, (_, i) => 'H0-' + String(i + 1).padStart(2, '0'));
  if (!Array.isArray(controls) || controls.length !== 10) {
    errors.push('Exactly ten H0 delivery controls are required.');
  } else {
    const ids = [];
    for (const item of controls) {
      if (!isRecord(item)) {
        errors.push('Every H0 control must be an object.');
        continue;
      }
      ids.push(item.id);
      if (!isText(item.title) || !isText(item.acceptance_criteria) || !isTextList(item.required_evidence)) {
        errors.push('Every H0 control requires non-empty text fields and a non-empty evidence list.');
      }
    }
    if (new Set(ids).size !== 10 || expectedControls.some(id => !ids.includes(id))) {
      errors.push('H0 control IDs must be unique and complete.');
    }
  }

  const steps = data.steps;
  if (!Array.isArray(steps) || steps.length !== 100) {
    errors.push('Exactly 100 permanent roadmap steps are required.');
    return errors;
  }

  const ids = steps.map(item => isRecord(item) ? item.id : undefined);
  if (new Set(ids).size !== 100 || Array.from({ length: 100 }, (_, i) => i + 1).some(id => !ids.includes(id))) {
    errors.push('Roadmap step IDs must be unique and cover 1 through 100.');
  }

  const graph = new Map();
  for (const item of steps) {
    if (!isRecord(item)) {
      errors.push('Every roadmap step must be an object.');
      continue;
    }
    if (!/^H(?:[1-9]|10)$/.test(item.head ?? '') || !isText(item.workstream) || !isText(item.title) || !isText(item.acceptance_criteria)) {
      errors.push('Every roadmap step requires a valid head and non-empty text fields.');
    }
    if (!ALLOWED_DISPOSITIONS.has(item.disposition) || !ALLOWED_GRADES.has(item.quality_grade)) {
      errors.push('Every roadmap step requires an allowed disposition and quality grade.');
    }
    if (!Array.isArray(item.dependencies)) {
      errors.push('Roadmap dependencies must be an array of permanent step IDs.');
    } else {
      if (new Set(item.dependencies).size !== item.dependencies.length) {
        errors.push('Roadmap dependencies must not contain duplicate IDs.');
      }
      if (item.dependencies.some(id => !Number.isInteger(id) || id < 1 || id > 100 || id === item.id)) {
        errors.push('Roadmap dependencies must reference other permanent step IDs.');
      } else if (Number.isInteger(item.id)) {
        graph.set(item.id, item.dependencies);
      }
    }
    if (!isTextList(item.required_evidence)) {
      errors.push('Every roadmap step requires at least one non-empty evidence requirement.');
    }
    if (Object.hasOwn(item, 'status')) {
      errors.push('Completion status must not be authored in the planning source.');
    }
  }

  const visiting = new Set();
  const visited = new Set();
  const hasCycle = id => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dependency of graph.get(id) ?? []) {
      if (graph.has(dependency) && hasCycle(dependency)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  for (const id of graph.keys()) {
    if (hasCycle(id)) {
      errors.push('Roadmap dependencies must not contain cycles.');
      break;
    }
  }

  return errors;
}

const cell = value => String(value ?? '').replace(/\\|/g, '\\\\|').replace(/\\r?\\n/g, ' ').trim();
const list = values => (values ?? []).map(cell).join('; ');

export function renderRegister(data) {
  const errors = validateRegister(data);
  if (errors.length) throw new Error(errors.join('\\n'));
  const controls = data.delivery_system_head.items;
  const steps = data.steps;
  const counts = Object.fromEntries(['pilot', 'defer', 'decision', 'scope_review'].map(key => [key, steps.filter(item => item.disposition === key).length]));
  const lines = [
    '# ClearBlock delivery register',
    '',
    '> Generated from project/steps.yml. Do not edit this file directly.',
    '> Planning classification is not completion status. No step is complete merely because it appears here.',
    '',
    '- Product: ' + cell(data.product),
    '- Initial society: ' + cell(data.initial_society),
    '- Planning distribution: ' + counts.pilot + ' pilot; ' + counts.defer + ' defer; ' + counts.decision + ' committee decision; ' + counts.scope_review + ' scope review.',
    '- Target distribution: ' + cell(data.pilot_policy.target_split),
    '',
    '## Delivery system controls',
    '',
    '| ID | Control | Acceptance criteria | Required evidence |',
    '|---|---|---|---|',
    ...controls.map(item => '| ' + cell(item.id) + ' | ' + cell(item.title) + ' | ' + cell(item.acceptance_criteria) + ' | ' + list(item.required_evidence) + ' |'),
    '',
    '## Product roadmap',
    '',
    '| ID | Head | Workstream | Title | Disposition | Grade | Dependencies | Acceptance criteria | Required evidence |',
    '|---:|---|---|---|---|---|---|---|---|',
    ...steps.map(item => '| ' + cell(item.id) + ' | ' + cell(item.head) + ' | ' + cell(item.workstream) + ' | ' + cell(item.title) + ' | ' + cell(item.disposition) + ' | ' + cell(item.quality_grade) + ' | ' + list(item.dependencies) + ' | ' + cell(item.acceptance_criteria) + ' | ' + list(item.required_evidence) + ' |'),
    '',
    '## Planning and release rules',
    '',
    '- Verified completion requires: ' + list(data.status_policy.verified_done_requires) + '.',
    '- Author claims are evidence: ' + (data.status_policy.author_claims_are_evidence ? 'yes' : 'no') + '.',
    '- Production release requires human approval: ' + (data.status_policy.production_release_requires_human_approval ? 'yes' : 'no') + '.',
    '- Pilot quality: ' + cell(data.pilot_policy.pilot_grade_definition),
    '- World-grade quality: ' + cell(data.pilot_policy.world_grade_definition),
    '- Scope note: ' + cell(data.pilot_policy.note),
    '- Payments: ' + cell(data.pilot_policy.payments),
    '- Restore: ' + cell(data.pilot_policy.restore),
    '- AI: ' + cell(data.pilot_policy.ai),
    '- Data: ' + cell(data.pilot_policy.data),
    ''
  ];
  return lines.join('\\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const data = JSON.parse(readFileSync(SOURCE, 'utf8'));
    const generated = renderRegister(data);
    if (process.argv.includes('--check')) {
      const current = readFileSync(OUTPUT, 'utf8');
      if (current !== generated) {
        process.stderr.write('Delivery register is stale. Regenerate docs/DELIVERY-REGISTER.md from project/steps.yml.\\n');
        process.exitCode = 1;
      } else {
        process.stdout.write('Delivery register matches project/steps.yml.\\n');
      }
    } else {
      writeFileSync(OUTPUT, generated);
      process.stdout.write('Generated docs/DELIVERY-REGISTER.md.\\n');
    }
  } catch (error) {
    process.stderr.write(error.message + '\\n');
    process.exitCode = 1;
  }
}
