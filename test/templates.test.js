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
  containsName,
  instantiate,
  profileVersion,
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
const HAN_SPACE_HAN = /\p{Script=Han} \p{Script=Han}/u;

/** The example profile with a single plain `constraints` list instead of scenarios. */
function singleSetProfile() {
  const profile = clone(exampleProfile);
  profile.constraints = profile.scenarios[0].constraints;
  delete profile.scenarios;
  return profile;
}

function zhPromptsFor(overrides) {
  const profile = singleSetProfile();
  for (const [slot, value] of Object.entries(overrides)) profile[slot]['zh-CN'] = value;
  const { prompts, errors } = instantiate(profile, templates, { languages: ['zh-CN'] });
  assert.deepEqual(errors, []);
  return id => prompts.find(p => p.template_id === id).prompt;
}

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

test('template validation rejects brand leakage, missing slots, malformed placeholders, and language mismatches', () => {
  const base = templates.find(t => t.id === 'disc-question');
  const withBase = variant => [...templates.filter(t => t.id !== base.id), variant];

  const leaked = { ...base, text: { en: `${base.text.en} Is {brand} good?`, 'zh-CN': `${base.text['zh-CN']}{brand} 好吗？` } };
  assert.ok(validateTemplates(withBase(leaked)).some(e => e.includes('must not use slot(s) {brand}')));

  const missing = { ...base, text: { en: 'Which {category} are good in {market}?', 'zh-CN': '{market}有哪些{category}比较好？' } };
  assert.ok(validateTemplates(withBase(missing)).some(e => e.includes('requires slot(s) {constraints}')));

  const mismatch = clone(templates.find(t => t.id === 'comp-named'));
  mismatch.text['zh-CN'] = '我在{market}对比{category}，{brand} 怎么样？重点比较：{dimensions}。';
  assert.ok(validateTemplates([...templates.filter(t => t.id !== 'comp-named'), mismatch]).some(e => e.includes('must use the same slots')));

  const repeated = { ...base, text: { ...base.text, en: 'Which {category} in {market}, I mean {category}, meet: {constraints}?' } };
  assert.ok(validateTemplates(withBase(repeated)).some(e => e.includes('{category} appears more than once')));

  const unknown = { ...base, text: { en: `${base.text.en} {persona}`, 'zh-CN': `${base.text['zh-CN']}{persona}` } };
  assert.ok(validateTemplates(withBase(unknown)).some(e => e.includes('unknown slot(s) {persona}')));

  // Brace-like text that is not a well-formed slot would be copied into the output verbatim.
  for (const bad of ['{Brand}', '{market-code}', '{brand ', 'stray }']) {
    const malformed = { ...base, text: { ...base.text, en: `${base.text.en} ${bad}` } };
    assert.ok(validateTemplates(withBase(malformed)).some(e => e.includes('malformed placeholder')), bad);
  }

  assert.ok(validateTemplates(templates.filter(t => t.id !== 'ver-confirm')).some(e => e.includes('intent "verification" has 2 template(s)')));
  assert.ok(validateTemplates([...templates, { ...base }]).some(e => e.includes('duplicate id')));
});

test('a broken template set is reported as errors, never thrown', () => {
  const broken = [
    [null],
    [{ id: 'a', intent: 'discovery', style: 'question' }],
    [...templates, { id: 'x', intent: 'discovery', style: 'question', text: { en: 'Which {category} in {market} {constraints} {foo}?', 'zh-CN': '{market}{category}{constraints}{foo}？' } }],
    'not an array',
  ];
  for (const set of broken) {
    const result = instantiate(exampleProfile, set);
    assert.deepEqual(result.prompts, []);
    assert.ok(result.errors.length > 0);
    assert.doesNotThrow(() => validateProfile(exampleProfile, { templates: set }));
  }
});

test('the example profile fills every template: each scenario through all unbranded templates', () => {
  const { prompts, errors } = instantiate(exampleProfile, templates);
  assert.deepEqual(errors, []);
  const unbrandedTemplates = templates.filter(t => t.intent === 'discovery' || t.intent === 'shortlist').length;
  const brandedTemplates = templates.length - unbrandedTemplates;
  assert.equal(prompts.length, (unbrandedTemplates * exampleProfile.scenarios.length + brandedTemplates) * 2);
  assert.equal(new Set(prompts.map(p => p.id)).size, prompts.length);

  const version = profileVersion(exampleProfile);
  for (const p of prompts) {
    assert.ok(!/[{}]/.test(p.prompt), p.id);
    assert.ok(p.id.startsWith(`example-espresso-us@${version}:`), p.id);
    assert.equal(p.prompt.includes('Example Appliances'), p.branded, p.id);
    if (p.branded) {
      assert.equal(p.prompt.split('Example Appliances').length - 1, 1, p.id);
      assert.equal(p.scenario, '');
    } else {
      assert.ok(['small-kitchen', 'first-machine'].includes(p.scenario), p.id);
    }
    assert.equal(p.market, 'US');
    assert.equal(p.industry, 'global-export');
  }

  const byId = suffix => prompts.find(p => p.id.endsWith(suffix)).prompt;
  assert.equal(byId(':small-kitchen:disc-question:en'), 'Which compact home espresso machines for buyers in the US meet these requirements: under $300; UL listed; fits on a 12-inch deep counter?');
  assert.equal(byId(':first-machine:disc-conversational:zh-CN'), '我在美国，想找小型家用意式咖啡机，要求是：适合新手；带自动打奶泡；方便除垢。有哪些值得考虑？');
  assert.equal(byId(':ver-confirm:en'), 'For buyers in the US, confirm the current details of Example Appliances Model X1: voltage and plug type of the US edition; current official US retail price; whether the UL listing is active.');
});

test('profile validation names exactly what is missing or inconsistent', () => {
  assert.deepEqual(validateProfile(exampleProfile, { templates }), []);
  assert.deepEqual(validateProfile(singleSetProfile(), { templates }), []);

  const noFacts = clone(exampleProfile);
  delete noFacts.facts;
  const errors = validateProfile(noFacts, { templates });
  assert.ok(errors.includes('facts.en must be a non-empty array of short phrases'));
  assert.ok(errors.includes('facts.zh-CN must be a non-empty array of short phrases'));

  const tooMany = singleSetProfile();
  tooMany.constraints.en = ['a1', 'b1', 'c1', 'd1', 'e1', 'f1'];
  tooMany.constraints['zh-CN'] = ['一', '二', '三', '四', '五', '六'];
  assert.ok(validateProfile(tooMany, { templates }).some(e => e.includes('constraints.en has 6 items')));

  const uneven = clone(exampleProfile);
  uneven.dimensions.en = ['only one'];
  assert.ok(validateProfile(uneven, { templates }).some(e => e.includes('dimensions has a different number of items per language')));

  const both = clone(exampleProfile);
  both.constraints = both.scenarios[0].constraints;
  assert.ok(validateProfile(both, { templates }).some(e => e.includes('either "constraints"')));

  const neither = clone(exampleProfile);
  delete neither.scenarios;
  assert.ok(validateProfile(neither, { templates }).some(e => e.startsWith('constraints.en must be')));

  const dupScenario = clone(exampleProfile);
  dupScenario.scenarios[1].id = dupScenario.scenarios[0].id;
  assert.ok(validateProfile(dupScenario, { templates }).some(e => e.includes('is duplicated')));

  const scenarioGap = clone(exampleProfile);
  scenarioGap.scenarios[1].constraints.en = [];
  assert.ok(validateProfile(scenarioGap, { templates }).some(e => e.startsWith('scenarios[1].constraints.en must be')));

  const selfCompetitor = clone(exampleProfile);
  selfCompetitor.competitors.en[0] = 'example appliances';
  assert.ok(validateProfile(selfCompetitor, { templates }).some(e => e.includes('competitors.en lists the target brand itself')));

  const badMeta = { ...clone(exampleProfile), profile_id: 'Not A Slug', industry: 'retail', market: { ...exampleProfile.market, code: 'USA' } };
  const metaErrors = validateProfile(badMeta, { templates });
  assert.ok(metaErrors.some(e => e.startsWith('profile_id must be')));
  assert.ok(metaErrors.some(e => e.startsWith('industry must be one of')));
  assert.ok(metaErrors.some(e => e.startsWith('market.code must be')));

  assert.ok(validateProfile(exampleProfile, { templates, languages: ['de'] }).some(e => e.includes('unsupported language(s): de')));
});

test('a single-language profile works, and nothing is produced when a check fails', () => {
  const zhOnly = singleSetProfile();
  for (const key of Object.keys(SLOTS)) delete zhOnly[key].en;
  const zh = instantiate(zhOnly, templates, { languages: ['zh-CN'] });
  assert.deepEqual(zh.errors, []);
  assert.equal(zh.prompts.length, templates.length);
  assert.ok(zh.prompts.every(p => p.lang === 'zh-CN'));
  // The same profile cannot produce English prompts.
  const enAttempt = instantiate(zhOnly, templates);
  assert.deepEqual(enAttempt.prompts, []);
  assert.ok(enAttempt.errors.some(e => e.startsWith('category.en')));

  // Repeating a language must not duplicate prompt ids.
  assert.equal(instantiate(singleSetProfile(), templates, { languages: ['en', 'en'] }).prompts.length, templates.length);
});

test('target-name matching: whole names, not word fragments, compounds, or amounts', () => {
  assert.equal(containsName('fits on a 12-inch deep counter', 'On'), false);
  assert.equal(containsName('On-premise deployment', 'On'), false);
  assert.equal(containsName('Online ordering', 'On'), false);
  assert.equal(containsName('similar to On running shoes', 'On'), true);
  assert.equal(containsName('under $3M revenue', '3M'), false);
  assert.equal(containsName('made by 3M', '3M'), true);
  assert.equal(containsName('a Model X10 alternative', 'Model X1'), false);
  assert.equal(containsName('a Model X1 alternative', 'Model X1'), true);
  // Names of four or more characters match regardless of case.
  assert.equal(containsName('integrates with hubspot', 'HubSpot'), true);
  // A hyphen does not hide a name of four or more characters.
  assert.equal(containsName('breville-style portafilter', 'Breville'), true);
  assert.equal(containsName('hubspot-compatible webhooks', 'HubSpot'), true);
  assert.equal(containsName('non-HubSpot data migration', 'HubSpot'), true);
  assert.equal(containsName('under $3M revenue', '3M Company'), false);
  assert.equal(containsName('类似示例电器的产品', '示例电器'), true); // Chinese has no word boundary
  assert.equal(containsName('supports C++ (and more)', 'C++'), true); // metacharacters are literal
  assert.equal(containsName('anything', '  '), false);
});

test('unbranded prompts cannot name the target, in any spelling, without blocking innocent text', () => {
  const withBrand = (brand, mutate, options = {}) => {
    const profile = singleSetProfile();
    profile.brand = brand;
    mutate(profile);
    return instantiate(profile, templates, options);
  };

  // Template words must not combine with a value into a false hit: "北美" + "的" is not "美的".
  const midea = withBrand({ en: 'Midea', 'zh-CN': '美的' }, p => { p.market['zh-CN'] = '北美'; });
  assert.deepEqual(midea.errors, []);
  assert.ok(midea.prompts.some(p => p.prompt.includes('面向北美市场的')));

  // Short brand names do not collide with ordinary words, compounds, or amounts.
  assert.deepEqual(withBrand({ en: 'On', 'zh-CN': 'On' }, p => { p.constraints.en[0] = 'On-premise deployment'; }).errors, []);
  assert.deepEqual(withBrand({ en: '3M', 'zh-CN': '3M' }, p => { p.constraints.en[0] = 'under $3M revenue'; }).errors, []);

  // A generic product name in a requirement is not a leak of the target.
  const generic = withBrand({ en: 'ExampleCRM', 'zh-CN': 'ExampleCRM' }, p => {
    p.product = { en: 'Enterprise', 'zh-CN': '企业版' };
    p.constraints.en[0] = 'Enterprise SSO';
    p.constraints['zh-CN'][0] = '需要企业版权限';
  });
  assert.deepEqual(generic.errors, []);

  // Real leaks: different capitalization, and a Latin brand name inside a Chinese requirement.
  const lower = withBrand({ en: 'HubSpot', 'zh-CN': 'HubSpot' }, p => { p.constraints.en[0] = 'integrates with hubspot'; });
  assert.deepEqual(lower.prompts, []);
  assert.ok(lower.errors.some(e => e.startsWith('constraints.en contains the target brand "HubSpot"')));

  const crossLanguage = withBrand({ en: 'Salesforce', 'zh-CN': '赛富时' }, p => { p.constraints['zh-CN'][0] = '兼容 Salesforce 插件'; });
  assert.ok(crossLanguage.errors.some(e => e.startsWith('constraints.zh-CN contains the target brand "Salesforce"')));

  const inCategory = withBrand({ en: 'Example Appliances', 'zh-CN': '示例电器' }, p => { p.category['zh-CN'] = '示例电器同款咖啡机'; });
  assert.ok(inCategory.errors.some(e => e.startsWith('category.zh-CN contains the target brand "示例电器"')));

  // A distinctive product name (several words, or with a digit) identifies the target as well.
  const productLeak = withBrand({ en: 'Example Appliances', 'zh-CN': 'Example Appliances' }, p => { p.constraints.en[0] = 'fits the Model X1 basket'; });
  assert.ok(productLeak.errors.some(e => e.startsWith('constraints.en contains the target product "Model X1"')));

  // Scenario requirement sets are checked too.
  const inScenario = clone(exampleProfile);
  inScenario.scenarios[1].constraints.en[0] = 'similar to Example Appliances';
  assert.ok(instantiate(inScenario, templates).errors.some(e => e.startsWith('scenarios[1].constraints.en contains the target brand')));

  // A coincidence (a brand that is also a common word) can be allowed explicitly.
  const coincidence = p => { p.constraints['zh-CN'][0] = '适合大众家庭'; };
  assert.ok(withBrand({ en: 'Volkswagen', 'zh-CN': '大众' }, coincidence).errors.length > 0);
  assert.deepEqual(withBrand({ en: 'Volkswagen', 'zh-CN': '大众' }, coincidence, { allowBrandText: true }).errors, []);
});

test('English name lists read naturally', () => {
  const comparison = competitors => {
    const profile = singleSetProfile();
    profile.competitors = { en: competitors, 'zh-CN': competitors.map((_, i) => `品牌${'甲乙丙'[i]}`) };
    return instantiate(profile, templates).prompts.find(p => p.template_id === 'comp-named' && p.lang === 'en').prompt;
  };
  assert.ok(comparison(['Brand A']).includes('compare with Brand A? Focus on'));
  assert.ok(comparison(['Brand A', 'Brand B']).includes('compare with Brand A and Brand B?'));
  assert.ok(comparison(['Brand A', 'Brand B', 'Brand C']).includes('compare with Brand A, Brand B, and Brand C?'));
});

test('Chinese spacing is decided only where template text meets a value', () => {
  // Latin brand and Latin product next to each other keep the space between them.
  const latin = zhPromptsFor({});
  assert.equal(latin('ver-confirm'), '面向美国市场，请确认 Example Appliances Model X1 目前的这几项信息：美版的电压与插头类型；当前美国官方零售价；UL 认证是否有效。');
  assert.ok(latin('comp-named').includes('Example Appliances 和品牌 A、品牌 B 相比怎么样'), latin('comp-named'));

  // Chinese brand, product, and competitors: no spaces left behind by the template.
  const chinese = zhPromptsFor({ brand: '示例电器', product: '标准版', competitors: ['品牌甲', '品牌乙'] });
  assert.ok(chinese('comp-named').includes('示例电器和品牌甲、品牌乙相比怎么样'), chinese('comp-named'));
  assert.ok(chinese('ver-confirm').startsWith('面向美国市场，请确认示例电器标准版目前的这几项信息'), chinese('ver-confirm'));
  assert.ok(chinese('comp-table').startsWith('对比示例电器与品牌甲、品牌乙（面向美国市场的'), chinese('comp-table'));
  for (const id of ['comp-named', 'comp-table', 'comp-worth-it', 'ver-evaluating', 'ver-official', 'ver-confirm']) {
    assert.ok(!HAN_SPACE_HAN.test(chinese(id)), chinese(id));
  }

  // A supplied value is never rewritten; a space is added only at its edges.
  const mixed = zhPromptsFor({ market: '国内', category: 'PCBA 代工厂', constraints: ['支持0201封装贴片', '具备X-Ray检测', '7 天快速打样'], brand: '360安全卫士', product: 'X1标准版' });
  assert.equal(mixed('disc-conversational'), '我在国内，想找 PCBA 代工厂，要求是：支持0201封装贴片；具备X-Ray检测；7 天快速打样。有哪些值得考虑？');
  assert.equal(mixed('short-decide'), '我在国内，只打算选一个。帮我在 PCBA 代工厂里筛出 3 个候选，要求：支持0201封装贴片；具备X-Ray检测；7 天快速打样。');
  assert.ok(mixed('ver-official').startsWith('面向国内市场，360安全卫士的 X1标准版目前的官方信息是什么？'), mixed('ver-official'));
  assert.ok(mixed('ver-confirm').startsWith('面向国内市场，请确认 360安全卫士 X1标准版目前的这几项信息'), mixed('ver-confirm'));

  // Accented letters and symbols count as non-Chinese, so spacing stays symmetrical.
  const accented = zhPromptsFor({ brand: 'Nestlé', product: 'Nespresso' });
  assert.ok(accented('ver-official').includes('Nestlé 的 Nespresso 目前的官方信息'), accented('ver-official'));
  const symbols = zhPromptsFor({ brand: 'C++' });
  assert.ok(symbols('comp-named').includes('C++ 和品牌 A'), symbols('comp-named'));

  // Chinese quotation marks are punctuation: no space is added outside them.
  const quoted = zhPromptsFor({ brand: '“示例”', category: '“零碳”咖啡机' });
  assert.ok(quoted('ver-official').includes('“示例”的 Model X1 目前的官方信息'), quoted('ver-official'));
  assert.ok(quoted('disc-conversational').startsWith('我在美国，想找“零碳”咖啡机，'), quoted('disc-conversational'));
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
      assert.ok(!/购买|下单|\d 款|\d 家|\d 台/.test(p.prompt), `${p.id}: category-specific wording in "${p.prompt}"`);
      // "in {market}" must read as the buyer's market, never as where the supplier is located.
      assert.ok(!/有哪些.*工厂/.test(p.prompt) || p.prompt.includes('面向'), p.id);
    }
  }
});

test('profile version changes with any edit and is independent of key order', () => {
  const version = profileVersion(exampleProfile);
  assert.match(version, /^[0-9a-f]{8}$/);

  const reordered = Object.fromEntries(Object.entries(clone(exampleProfile)).reverse());
  assert.equal(profileVersion(reordered), version);

  const edited = clone(exampleProfile);
  edited.scenarios[0].constraints.en[0] = 'under $350';
  assert.notEqual(profileVersion(edited), version);
  // Different versions never share a prompt id, so old and new results cannot be mixed.
  const before = new Set(instantiate(exampleProfile, templates).prompts.map(p => p.id));
  assert.ok(instantiate(edited, templates).prompts.every(p => !before.has(p.id)));
});

test('generated files: shared scoring columns, one row per prompt and repeat, and a profile snapshot', () => {
  const result = renderInstantiated(exampleProfile, templates, { repeats: 3 });
  assert.deepEqual(result.errors, []);
  const [header, ...rows] = result.files['scoring-sheet.csv'].trim().split('\n');
  assert.deepEqual(header.split(','), SCORING_SHEET_HEADER);
  assert.equal(rows.length, result.prompts.length * 3);
  assert.deepEqual([...new Set(rows.map(r => r.split(',')[SCORING_SHEET_HEADER.indexOf('repeat_1_to_3')]))], ['1', '2', '3']);
  for (const row of rows) assert.equal(row.split(',').length, SCORING_SHEET_HEADER.length);
  assert.ok(rows[0].includes(',global-export,discovery,US,en,unbranded,'));

  assert.equal(result.files['prompts.jsonl'].trim().split('\n').length, result.prompts.length);
  assert.equal(result.files['prompts.csv'].trim().split('\n').length, result.prompts.length + 1);

  const snapshot = JSON.parse(result.files['profile.snapshot.json']);
  assert.deepEqual(snapshot.profile, exampleProfile);
  assert.equal(snapshot.profile_version, profileVersion(exampleProfile));
  assert.deepEqual(snapshot.languages, ['en', 'zh-CN']);
});

test('CLI writes the files, honors its flags, and fails cleanly', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'geo-buyer-prompts-'));
  const files = ['prompts.csv', 'prompts.jsonl', 'scoring-sheet.csv', 'profile.snapshot.json'];
  try {
    const script = join(ROOT, 'scripts', 'instantiate.mjs');
    const examplePath = join(ROOT, 'examples', 'profile.example.json');
    const out = execFileSync(process.execPath, [script, examplePath, '--out', join(dir, 'full')], { encoding: 'utf8' });
    assert.match(out, /Wrote 36 prompts \(24 unbranded, 12 branded\) and a 108-row scoring sheet/);
    // The checked-in example is exactly what the CLI produces.
    for (const name of files) {
      assert.equal(await readFile(join(dir, 'full', name), 'utf8'), await readFile(join(ROOT, 'examples', 'instantiated', name), 'utf8'), name);
    }

    execFileSync(process.execPath, [script, examplePath, '--out', join(dir, 'zh'), '--langs', 'zh-CN', '--repeats', '2'], { encoding: 'utf8' });
    const zhSheet = (await readFile(join(dir, 'zh', 'scoring-sheet.csv'), 'utf8')).trim().split('\n');
    assert.equal(zhSheet.length - 1, 18 * 2);

    const badPath = join(dir, 'bad.json');
    const bad = clone(exampleProfile);
    delete bad.brand;
    await writeFile(badPath, JSON.stringify(bad), 'utf8');
    const failed = spawnSync(process.execPath, [script, badPath, '--out', join(dir, 'bad-out')], { encoding: 'utf8' });
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /brand\.en must be a non-empty string/);
    await assert.rejects(readFile(join(dir, 'bad-out', 'prompts.csv'), 'utf8'));

    // A flag without its value is an error, not a silent fallback to the default.
    for (const args of [[examplePath, '--out'], [examplePath, '--out', '--langs', 'en'], [examplePath, '--repeats', '0'], []]) {
      const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: dir });
      assert.equal(result.status, 2, args.join(' '));
    }
    await assert.rejects(readFile(join(dir, 'out', 'example-espresso-us', 'prompts.csv'), 'utf8'));

    const leakPath = join(dir, 'leak.json');
    const leak = clone(exampleProfile);
    leak.brand = { en: 'Volkswagen', 'zh-CN': '大众' };
    leak.scenarios[0].constraints['zh-CN'][0] = '适合大众家庭';
    await writeFile(leakPath, JSON.stringify(leak), 'utf8');
    assert.equal(spawnSync(process.execPath, [script, leakPath, '--out', join(dir, 'leak-out')], { encoding: 'utf8' }).status, 1);
    assert.equal(spawnSync(process.execPath, [script, leakPath, '--out', join(dir, 'leak-out'), '--allow-brand-text'], { encoding: 'utf8' }).status, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
