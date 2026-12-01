// Offline strict schema, placeholder hygiene, minimum coverage, idempotency, and byte-drift validator.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderAll, loadSources } from './render.mjs';
import { validateTemplates, validateProfile } from './instantiate.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const EXACT_KEYS = ['id', 'industry', 'intent', 'market', 'text'];
const VALID_INDUSTRIES = new Set(['global-export', 'consumer', 'beauty', 'manufacturing', 'b2b-saas']);
const VALID_INTENTS = new Set(['discovery', 'shortlist', 'comparison', 'verification']);
const BRANDED_INTENTS = new Set(['comparison', 'verification']);
const ID_RE = /^[a-z][a-z0-9]{2}-\d{3}$/;
const ISO_ALPHA2_RE = /^[A-Z]{2}$/;
const PLACEHOLDER_RE = /\{[^}]+\}/g;
export const MIN_SCENARIOS_PER_CELL = 3;

export function validatePrompts(prompts, { enforceBalance = true } = {}) {
  const errors = [];
  if (!Array.isArray(prompts) || prompts.length === 0) {
    return ['data/prompts.json must be a non-empty array'];
  }

  const seenIds = new Set();
  const seenEn = new Set();
  const seenZh = new Set();
  const countsByIndustryIntent = new Map();

  prompts.forEach((p, idx) => {
    const label = `prompts[${idx}] (${p?.id || 'unknown'})`;
    if (!p || typeof p !== 'object' || Array.isArray(p)) {
      errors.push(`${label}: entry must be an object`);
      return;
    }

    const keys = Object.keys(p).sort();
    if (keys.join(',') !== EXACT_KEYS.join(',')) {
      errors.push(`${label}: keys must match exact schema [${EXACT_KEYS.join(', ')}]`);
      return;
    }

    if (typeof p.id !== 'string' || !ID_RE.test(p.id)) {
      errors.push(`${label}: invalid id format "${p.id}"`);
    } else if (seenIds.has(p.id)) {
      errors.push(`${label}: duplicate id "${p.id}"`);
    } else {
      seenIds.add(p.id);
    }

    if (!VALID_INDUSTRIES.has(p.industry)) {
      errors.push(`${label}: invalid industry "${p.industry}"`);
    }

    if (!VALID_INTENTS.has(p.intent)) {
      errors.push(`${label}: invalid intent "${p.intent}"`);
    } else if (VALID_INDUSTRIES.has(p.industry)) {
      const k = `${p.industry}:${p.intent}`;
      countsByIndustryIntent.set(k, (countsByIndustryIntent.get(k) || 0) + 1);
    }

    if (typeof p.market !== 'string' || !ISO_ALPHA2_RE.test(p.market)) {
      errors.push(`${label}: market must be ISO 3166-1 alpha-2 (e.g. US, CN, DE), got "${p.market}"`);
    }

    if (!p.text || typeof p.text !== 'object' || Array.isArray(p.text)) {
      errors.push(`${label}: text must be an object with en and zh-CN`);
      return;
    }
    const textKeys = Object.keys(p.text).sort();
    if (textKeys.join(',') !== 'en,zh-CN') {
      errors.push(`${label}: text must have exact keys [en, zh-CN]`);
      return;
    }

    const en = p.text.en;
    const zh = p.text['zh-CN'];
    if (typeof en !== 'string' || en.trim().length < 20) {
      errors.push(`${label}: text.en is too short or empty`);
    } else {
      const normEn = en.trim().toLowerCase();
      if (seenEn.has(normEn)) errors.push(`${label}: duplicate English prompt`);
      seenEn.add(normEn);
    }
    if (typeof zh !== 'string' || zh.trim().length < 12) {
      errors.push(`${label}: text.zh-CN is too short or empty`);
    } else {
      const normZh = zh.trim();
      if (seenZh.has(normZh)) errors.push(`${label}: duplicate Chinese prompt`);
      seenZh.add(normZh);
    }

    // Strict placeholder hygiene:
    // - discovery & shortlist: 0 placeholders allowed
    // - comparison & verification: EXACTLY 1 `{brand}` in both en and zh-CN, no other placeholders
    const expectedCount = BRANDED_INTENTS.has(p.intent) ? 1 : 0;
    for (const [lang, val] of [['en', en], ['zh-CN', zh]]) {
      const found = String(val || '').match(PLACEHOLDER_RE) || [];
      const nonBrand = found.filter(tok => tok !== '{brand}');
      if (nonBrand.length > 0) {
        errors.push(`${label} (${lang}): unsupported placeholder(s) ${nonBrand.join(', ')}; only {brand} is allowed`);
      }
      if (found.length !== expectedCount) {
        errors.push(`${label} (${lang}): intent "${p.intent}" requires exactly ${expectedCount} {brand} placeholder(s), found ${found.length}`);
      }
    }
  });

  // Coverage floor, not an exact quota: contributors may add scenarios to any cell, but no
  // industry x intent cell may drop below the minimum needed for a per-cell readout.
  if (enforceBalance) {
    for (const ind of VALID_INDUSTRIES) {
      for (const intent of VALID_INTENTS) {
        const c = countsByIndustryIntent.get(`${ind}:${intent}`) || 0;
        if (c < MIN_SCENARIOS_PER_CELL) {
          errors.push(`coverage check failed: "${ind}:${intent}" has ${c} scenarios (minimum ${MIN_SCENARIOS_PER_CELL})`);
        }
      }
    }
  }

  return errors;
}

export async function checkByteDriftAndIdempotency(rootDir = ROOT) {
  const { prompts, templates, exampleProfile } = await loadSources(rootDir);
  const pass1 = renderAll(prompts, templates, exampleProfile);
  const pass2 = renderAll(prompts, templates, exampleProfile);
  const drift = [];

  for (const [rel, expected] of Object.entries(pass1)) {
    if (expected !== pass2[rel]) {
      drift.push(`${rel}: non-deterministic output between consecutive renders`);
      continue;
    }
    let actual = '';
    try {
      actual = await readFile(join(rootDir, rel), 'utf8');
    } catch {
      drift.push(`${rel}: missing generated file`);
      continue;
    }
    if (actual.includes('\r\n')) {
      drift.push(`${rel}: contains CRLF line endings (expected LF)`);
    } else if (actual !== expected) {
      drift.push(`${rel}: out of sync with its sources (run \`npm run render\`)`);
    }
  }
  return drift;
}

// Compare as file URLs: a raw `file://${argv[1]}` never matches when the path contains spaces or
// non-ASCII characters, which silently skipped this entry point.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { prompts, templates, exampleProfile } = await loadSources(ROOT);
  const schemaErrors = [
    ...validatePrompts(prompts),
    ...validateTemplates(templates),
    ...validateProfile(exampleProfile, { templates }).map(e => `examples/profile.example.json: ${e}`),
  ];
  const driftErrors = schemaErrors.length ? [] : await checkByteDriftAndIdempotency(ROOT);
  const allErrors = [...schemaErrors, ...driftErrors];
  if (allErrors.length) {
    console.error('Validation failed:\n- ' + allErrors.join('\n- '));
    process.exit(1);
  }
  console.log(`Validation passed: ${templates.length} templates, ${prompts.length} reference scenarios (${prompts.length * 2} prompts), 0 schema errors, 0 byte drift across generated files.`);
}
