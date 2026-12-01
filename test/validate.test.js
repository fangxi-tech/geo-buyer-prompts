import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePrompts, checkByteDriftAndIdempotency, MIN_SCENARIOS_PER_CELL } from '../scripts/validate.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const unbrandedSample = {
  id: 'mfg-901',
  industry: 'manufacturing',
  intent: 'discovery',
  market: 'US',
  text: {
    en: 'Which ISO 13485 CNC machining suppliers in China hold +/-0.01 mm tolerance for low-volume aluminum prototypes?',
    'zh-CN': '中国具备 ISO 13485 认证且支持 ±0.01 毫米公差小批量铝件打样的 CNC 厂家有哪些？',
  },
};

const brandedSample = {
  id: 'mfg-902',
  industry: 'manufacturing',
  intent: 'verification',
  market: 'US',
  text: {
    en: 'Verify {brand} active IATF 16949 certification scope, registered factory location, and stated MOQ.',
    'zh-CN': '核实 {brand} 有效的 IATF 16949 认证范围、工厂所在地以及公开最小起订量。',
  },
};

test('repository data/prompts.json passes strict schema, minimum coverage, idempotency, and zero byte drift', async () => {
  const prompts = JSON.parse(await readFile(join(ROOT, 'data', 'prompts.json'), 'utf8'));
  assert.ok(prompts.length >= 60);
  assert.deepEqual(validatePrompts(prompts), []);
  assert.deepEqual(await checkByteDriftAndIdempotency(ROOT), []);
});

test('enforces placeholder hygiene: 0 {brand} for unbranded intents, exact 1 {brand} for branded intents', () => {
  const leakedBrand = {
    ...unbrandedSample,
    text: { ...unbrandedSample.text, en: 'Which {brand} ISO 13485 CNC suppliers exist in China for aluminum?' },
  };
  assert.ok(validatePrompts([leakedBrand], { enforceBalance: false }).some(e => e.includes('requires exactly 0 {brand}')));

  const missingBrand = {
    ...brandedSample,
    text: { ...brandedSample.text, 'zh-CN': '核实该品牌有效的 IATF 16949 认证范围、工厂所在地以及最小起订量。' },
  };
  assert.ok(validatePrompts([missingBrand], { enforceBalance: false }).some(e => e.includes('requires exactly 1 {brand}')));

  const extraPlaceholder = {
    ...brandedSample,
    text: { ...brandedSample.text, en: 'Compare {brand} against {competitor} on active IATF 16949 certification.' },
  };
  assert.ok(validatePrompts([extraPlaceholder], { enforceBalance: false }).some(e => e.includes('unsupported placeholder')));
});

test('rejects invalid ISO market code, extra keys, and duplicate IDs', () => {
  const badMarket = { ...unbrandedSample, market: 'USA' };
  assert.ok(validatePrompts([badMarket], { enforceBalance: false }).some(e => e.includes('ISO 3166-1 alpha-2')));

  const extraKey = { ...unbrandedSample, note: 'not allowed' };
  assert.ok(validatePrompts([extraKey], { enforceBalance: false }).some(e => e.includes('exact schema')));

  const dupId = {
    ...brandedSample,
    id: unbrandedSample.id,
  };
  assert.ok(validatePrompts([unbrandedSample, dupId], { enforceBalance: false }).some(e => e.includes('duplicate id')));
});

test('coverage is a per-cell minimum: adding scenarios passes, dropping a cell below the floor fails', async () => {
  const prompts = JSON.parse(await readFile(join(ROOT, 'data', 'prompts.json'), 'utf8'));

  // A contributor adds one extra scenario to a single cell: still valid.
  assert.deepEqual(validatePrompts([...prompts, unbrandedSample]), []);
  assert.deepEqual(validatePrompts([...prompts, unbrandedSample, brandedSample]), []);

  // Thinning a cell to one below the floor is rejected, however many scenarios it holds today.
  const inCell = p => p.industry === 'beauty' && p.intent === 'shortlist';
  const kept = new Set(prompts.filter(inCell).slice(0, MIN_SCENARIOS_PER_CELL - 1).map(p => p.id));
  const thinned = prompts.filter(p => !inCell(p) || kept.has(p.id));
  assert.equal(thinned.filter(inCell).length, MIN_SCENARIOS_PER_CELL - 1);
  const errors = validatePrompts(thinned);
  assert.ok(errors.some(e => e.includes('coverage check failed') && e.includes('beauty:shortlist')));
});

test('scoring sheet carries every column the protocol tells raters to record', async () => {
  const sheet = await readFile(join(ROOT, 'rubrics', 'scoring-sheet.csv'), 'utf8');
  const protocol = await readFile(join(ROOT, 'rubrics', 'scoring-protocol.md'), 'utf8');
  const [headerLine, ...rows] = sheet.trim().split('\n');
  const header = headerLine.split(',');

  for (const column of [
    'run_date', 'engine', 'surface', 'model_version', 'locale', 'search_mode', 'repeat_1_to_3',
    'mention_0_1', 'mention_sentiment', 'first_position', 'top3_0_1', 'first_pick_0_1',
    'verified_claims', 'checkable_claims', 'cited_claims', 'unverifiable_claims',
    'cited_urls', 'status_or_error',
  ]) {
    assert.ok(header.includes(column), `sheet is missing ${column}`);
    assert.ok(protocol.includes(`\`${column}\``), `protocol never mentions ${column}`);
  }
  assert.equal(new Set(header).size, header.length);
  // Template rows contain no quoted cells, so a plain split is a faithful cell count.
  for (const row of rows) assert.equal(row.split(',').length, header.length);
});
