import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  INTENT_IDS,
  STYLE_IDS,
  SLOTS,
  instantiate,
  renderInstantiated,
  slotsOf,
  validateProfile,
  validateTemplates,
} from '../scripts/instantiate.mjs';
import { SCORING_SHEET_HEADER } from '../scripts/sheet.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const readJson = async rel => JSON.parse(await readFile(join(ROOT, rel), 'utf8'));
const templates = await readJson('data/templates.json');
const exampleProfile = await readJson('examples/profile.example.json');

const clone = value => JSON.parse(JSON.stringify(value));

test('repository templates are valid: slot rules, matching languages, three styles per intent', () => {
  assert.deepEqual(validateTemplates(templates), []);
  for (const intent of INTENT_IDS) {
    const styles = templates.filter(t => t.intent === intent).map(t => t.style).sort();
    assert.deepEqual(styles, [...STYLE_IDS].sort(), intent);
  }
  // Every documented slot is used by at least one template, and no template uses an undocumented one.
  const used = new Set(templates.flatMap(t => slotsOf(t.text.en)));
  assert.deepEqual([...used].sort(), Object.keys(SLOTS).sort());
});

test('template validation rejects brand leakage, missing slots, and language mismatches', () => {
  const base = templates.find(t => t.id === 'disc-question');
  const withBase = variant => [...templates.filter(t => t.id !== base.id), variant];

  const leaked = { ...base, text: { en: `${base.text.en} Is {brand} good?`, 'zh-CN': `${base.text['zh-CN']}{brand} 好吗？` } };
  assert.ok(validateTemplates(withBase(leaked)).some(e => e.includes('must not use slot(s) {brand}')));

  const missing = { ...base, text: { en: 'Which {category} are good in {market}?', 'zh-CN': '{market}有哪些{category}比较好？' } };
  assert.ok(validateTemplates(withBase(missing)).some(e => e.includes('requires slot(s) {constraints}')));

  const mismatch = clone(templates.find(t => t.id === 'comp-named'));
  mismatch.text['zh-CN'] = '在{market}选{category}，{brand} 怎么样？重点比较：{dimensions}。';
  assert.ok(validateTemplates([...templates.filter(t => t.id !== 'comp-named'), mismatch]).some(e => e.includes('must use the same slots')));

  const repeated = { ...base, text: { ...base.text, en: 'Which {category} in {market}, I mean {category}, meet: {constraints}?' } };
  assert.ok(validateTemplates(withBase(repeated)).some(e => e.includes('{category} appears more than once')));

  const unknown = { ...base, text: { en: `${base.text.en} {persona}`, 'zh-CN': `${base.text['zh-CN']}{persona}` } };
  assert.ok(validateTemplates(withBase(unknown)).some(e => e.includes('unknown slot(s) {persona}')));

  assert.ok(validateTemplates(templates.filter(t => t.id !== 'ver-still-true')).some(e => e.includes('intent "verification" has 2 template(s)')));
  assert.ok(validateTemplates([...templates, { ...base }]).some(e => e.includes('duplicate id')));
});

test('the example profile fills every template in both languages', () => {
  const { prompts, errors } = instantiate(exampleProfile, templates);
  assert.deepEqual(errors, []);
  assert.equal(prompts.length, templates.length * 2);
  assert.equal(new Set(prompts.map(p => p.id)).size, prompts.length);

  for (const p of prompts) {
    assert.ok(!/[{}]/.test(p.prompt), p.id);
    const mentionsBrand = p.prompt.includes('Example Appliances');
    assert.equal(mentionsBrand, p.branded, p.id);
    if (p.branded) assert.equal(p.prompt.split('Example Appliances').length - 1, 1, p.id);
    assert.equal(p.market, 'US');
    assert.equal(p.industry, 'global-export');
  }
  assert.equal(
    prompts.find(p => p.id === 'example-espresso-us:disc-question:en').prompt,
    'Which compact home espresso machines available in the US meet these requirements: under $300; UL listed; fits on a 12-inch deep counter?',
  );
});

test('profile validation names exactly what is missing', () => {
  assert.deepEqual(validateProfile(exampleProfile, { templates }), []);

  const noFacts = clone(exampleProfile);
  delete noFacts.facts;
  const errors = validateProfile(noFacts, { templates });
  assert.ok(errors.includes('facts.en must be a non-empty array of short phrases'));
  assert.ok(errors.includes('facts.zh-CN must be a non-empty array of short phrases'));

  const tooMany = clone(exampleProfile);
  tooMany.constraints.en = ['a', 'b', 'c', 'd', 'e', 'f'];
  tooMany.constraints['zh-CN'] = ['一', '二', '三', '四', '五', '六'];
  assert.ok(validateProfile(tooMany, { templates }).some(e => e.includes('constraints.en has 6 items')));

  const uneven = clone(exampleProfile);
  uneven.dimensions.en = ['only one'];
  assert.ok(validateProfile(uneven, { templates }).some(e => e.includes('dimensions has a different number of items per language')));

  const badMeta = { ...clone(exampleProfile), profile_id: 'Not A Slug', industry: 'retail', market: { ...exampleProfile.market, code: 'USA' } };
  const metaErrors = validateProfile(badMeta, { templates });
  assert.ok(metaErrors.some(e => e.startsWith('profile_id must be')));
  assert.ok(metaErrors.some(e => e.startsWith('industry must be one of')));
  assert.ok(metaErrors.some(e => e.startsWith('market.code must be')));

  assert.ok(validateProfile(exampleProfile, { templates, languages: ['de'] }).some(e => e.includes('unsupported language(s): de')));
});

test('a single-language profile works, and nothing is produced when a check fails', () => {
  const zhOnly = clone(exampleProfile);
  for (const key of Object.keys(SLOTS)) delete zhOnly[key].en;
  const zh = instantiate(zhOnly, templates, { languages: ['zh-CN'] });
  assert.deepEqual(zh.errors, []);
  assert.equal(zh.prompts.length, templates.length);
  assert.ok(zh.prompts.every(p => p.lang === 'zh-CN'));
  // The same profile cannot produce English prompts.
  assert.ok(instantiate(zhOnly, templates).errors.some(e => e.startsWith('category.en')));

  // An unbranded prompt that names the target would make Mention meaningless.
  const leaky = clone(exampleProfile);
  leaky.constraints.en[0] = 'similar to Example Appliances';
  const result = instantiate(leaky, templates);
  assert.deepEqual(result.prompts, []);
  assert.ok(result.errors.some(e => e.includes('unbranded prompt contains the target brand "Example Appliances"')));
});

test('filled text reads naturally: name lists, and no stray spaces around Chinese values', () => {
  const comparison = (competitorsEn, competitorsZh, brandZh = 'Example Appliances') => {
    const profile = clone(exampleProfile);
    profile.competitors = { en: competitorsEn, 'zh-CN': competitorsZh };
    profile.brand['zh-CN'] = brandZh;
    const { prompts, errors } = instantiate(profile, templates);
    assert.deepEqual(errors, []);
    return {
      en: prompts.find(p => p.template_id === 'comp-named' && p.lang === 'en').prompt,
      zh: prompts.find(p => p.template_id === 'comp-named' && p.lang === 'zh-CN').prompt,
    };
  };

  assert.ok(comparison(['Brand A'], ['品牌甲']).en.includes('compare with Brand A? Focus on'));
  assert.ok(comparison(['Brand A', 'Brand B'], ['品牌甲', '品牌乙']).en.includes('compare with Brand A and Brand B?'));
  assert.ok(comparison(['Brand A', 'Brand B', 'Brand C'], ['品牌甲', '品牌乙', '品牌丙']).en.includes('compare with Brand A, Brand B, and Brand C?'));

  // Latin brand: keep the spaces that separate it from Chinese text.
  assert.ok(comparison(['Brand A'], ['品牌甲']).zh.includes('Example Appliances 和品牌甲相比怎么样'));
  // Chinese brand and competitors: no spaces left behind by the template.
  const allChinese = comparison(['Brand A', 'Brand B'], ['品牌甲', '品牌乙'], '示例电器').zh;
  assert.ok(allChinese.includes('示例电器和品牌甲、品牌乙相比怎么样'), allChinese);
  assert.ok(!/[一-鿿] [一-鿿]/.test(allChinese), allChinese);

  // A value that starts or ends with Latin text gets one space where it meets Chinese.
  const latinEdges = clone(exampleProfile);
  latinEdges.market['zh-CN'] = '国内';
  latinEdges.category['zh-CN'] = 'PCBA 代工厂';
  latinEdges.constraints['zh-CN'] = ['支持0201封装贴片', '具备X-Ray检测', '7天快速打样'];
  const zhPrompt = instantiate(latinEdges, templates, { languages: ['zh-CN'] }).prompts.find(p => p.template_id === 'disc-conversational').prompt;
  assert.equal(zhPrompt, '我在找国内的 PCBA 代工厂，要求是：支持 0201 封装贴片；具备 X-Ray 检测；7 天快速打样。有哪些值得考虑？');
});

test('templates hold up outside consumer retail: a factory and a software product', () => {
  const profiles = [
    {
      profile_id: 'example-pcba-cn',
      industry: 'manufacturing',
      market: { code: 'CN', en: 'China', 'zh-CN': '国内' },
      category: { en: 'PCBA contract manufacturers', 'zh-CN': 'PCBA 代工厂' },
      constraints: { en: ['0201 SMT assembly', 'X-ray inspection', '7-day prototyping'], 'zh-CN': ['支持 0201 封装贴片', '具备 X-Ray 检测', '7 天快速打样'] },
      brand: { en: 'Example Electronics', 'zh-CN': '示例电子' },
      product: { en: 'quick-turn PCBA service', 'zh-CN': '快速打样 PCBA 服务' },
      competitors: { en: ['Factory A'], 'zh-CN': ['甲工厂'] },
      dimensions: { en: ['minimum order quantity', 'tolerance control'], 'zh-CN': ['最小起订量', '公差控制'] },
      facts: { en: ['factory location', 'ISO 9001 certificate scope'], 'zh-CN': ['工厂所在地', 'ISO 9001 认证范围'] },
    },
    {
      profile_id: 'example-crm-us',
      industry: 'b2b-saas',
      market: { code: 'US', en: 'the US', 'zh-CN': '美国' },
      category: { en: 'CRM systems for a 200-person B2B sales team', 'zh-CN': '适合 200 人 B2B 销售团队的 CRM 系统' },
      constraints: { en: ['SOC 2 Type II', 'native Slack integration'], 'zh-CN': ['通过 SOC 2 Type II 认证', '原生集成 Slack'] },
      brand: { en: 'ExampleCRM', 'zh-CN': 'ExampleCRM' },
      product: { en: 'Team plan', 'zh-CN': 'Team 套餐' },
      competitors: { en: ['Vendor A', 'Vendor B'], 'zh-CN': ['厂商 A', '厂商 B'] },
      dimensions: { en: ['total cost of ownership', 'data export'], 'zh-CN': ['总拥有成本', '数据导出'] },
      facts: { en: ['current price per seat', 'supported SSO methods'], 'zh-CN': ['当前每席位价格', '支持的 SSO 方式'] },
    },
  ];
  for (const profile of profiles) {
    const { prompts, errors } = instantiate(profile, templates);
    assert.deepEqual(errors, [], profile.profile_id);
    assert.equal(prompts.length, templates.length * 2);
    for (const p of prompts) {
      assert.ok(!/[{}]/.test(p.prompt), p.id);
      assert.ok(!/\b(buy|purchase)\b/i.test(p.prompt), `${p.id}: retail-only verb in "${p.prompt}"`);
      assert.ok(!/购买|下单|\d 款/.test(p.prompt), `${p.id}: retail-only wording in "${p.prompt}"`);
    }
  }
});

test('generated scoring sheet uses the shared column set, one row per prompt and repeat', () => {
  const result = renderInstantiated(exampleProfile, templates, { repeats: 3 });
  assert.deepEqual(result.errors, []);
  const [header, ...rows] = result.files['scoring-sheet.csv'].trim().split('\n');
  assert.deepEqual(header.split(','), SCORING_SHEET_HEADER);
  assert.equal(rows.length, result.prompts.length * 3);
  assert.deepEqual([...new Set(rows.map(r => r.split(',')[SCORING_SHEET_HEADER.indexOf('repeat_1_to_3')]))], ['1', '2', '3']);
  assert.ok(rows[0].startsWith('example-espresso-us:disc-conversational:en,global-export,discovery,US,en,unbranded,'));
  for (const row of rows) assert.equal(row.split(',').length, SCORING_SHEET_HEADER.length);

  assert.equal(result.files['prompts.jsonl'].trim().split('\n').length, result.prompts.length);
  assert.equal(result.files['prompts.csv'].trim().split('\n').length, result.prompts.length + 1);
});

test('CLI writes the three files, honors --langs and --repeats, and fails cleanly on a bad profile', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'geo-buyer-prompts-'));
  try {
    const script = join(ROOT, 'scripts', 'instantiate.mjs');
    const out = execFileSync(process.execPath, [script, join(ROOT, 'examples', 'profile.example.json'), '--out', join(dir, 'full')], { encoding: 'utf8' });
    assert.match(out, /Wrote 24 prompts \(12 unbranded, 12 branded\) and a 72-row scoring sheet/);
    for (const name of ['prompts.csv', 'prompts.jsonl', 'scoring-sheet.csv']) {
      assert.ok((await readFile(join(dir, 'full', name), 'utf8')).length > 0, name);
    }
    // The checked-in example is exactly what the CLI produces.
    for (const name of ['prompts.csv', 'prompts.jsonl', 'scoring-sheet.csv']) {
      assert.equal(await readFile(join(dir, 'full', name), 'utf8'), await readFile(join(ROOT, 'examples', 'instantiated', name), 'utf8'), name);
    }

    execFileSync(process.execPath, [script, join(ROOT, 'examples', 'profile.example.json'), '--out', join(dir, 'zh'), '--langs', 'zh-CN', '--repeats', '2'], { encoding: 'utf8' });
    const zhSheet = (await readFile(join(dir, 'zh', 'scoring-sheet.csv'), 'utf8')).trim().split('\n');
    assert.equal(zhSheet.length - 1, 12 * 2);

    const badPath = join(dir, 'bad.json');
    const bad = clone(exampleProfile);
    delete bad.brand;
    await writeFile(badPath, JSON.stringify(bad), 'utf8');
    const failed = spawnSync(process.execPath, [script, badPath, '--out', join(dir, 'bad-out')], { encoding: 'utf8' });
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /brand\.en must be a non-empty string/);
    await assert.rejects(readFile(join(dir, 'bad-out', 'prompts.csv'), 'utf8'));

    const usage = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    assert.equal(usage.status, 2);
    assert.match(usage.stderr, /Usage:/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
