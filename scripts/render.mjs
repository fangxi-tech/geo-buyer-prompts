// Deterministic renderer: data/prompts.json + data/templates.json + examples/profile.example.json
// -> prompts.csv, prompts.jsonl, templates.csv, rubrics/scoring-sheet.csv, the instantiated
// example under examples/instantiated/, README.md, and README.zh-CN.md (UTF-8, LF line endings).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { csvCell, scoringRow, scoringSheetCsv } from './sheet.mjs';
import { SLOTS, renderInstantiated } from './instantiate.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export const INDUSTRIES = [
  { id: 'global-export', en: 'Global Export & Cross-Border', zh: '出海与跨境独立站' },
  { id: 'consumer', en: 'Consumer Brands & Appliances', zh: '消费品牌与小家电' },
  { id: 'beauty', en: 'Beauty & Personal Care', zh: '美妆个护' },
  { id: 'manufacturing', en: 'Manufacturing & Industrial OEM', zh: '制造业与工业代工' },
  { id: 'b2b-saas', en: 'B2B Enterprise Software & Services', zh: 'B2B 企业服务与软件' },
];

export const INTENTS = [
  { id: 'discovery', en: 'Discovery (unbranded)', zh: '品类发现（无品牌）' },
  { id: 'shortlist', en: 'Shortlist (unbranded)', zh: '前三初筛（无品牌）' },
  { id: 'comparison', en: 'Comparison (`{brand}`)', zh: '竞品对比（含 `{brand}`）' },
  { id: 'verification', en: 'Fact Verification (`{brand}`)', zh: '事实核验（含 `{brand}`）' },
];

export function sortPrompts(prompts) {
  return [...prompts].sort((a, b) => a.id.localeCompare(b.id));
}

export function renderPromptsCsv(prompts) {
  const sorted = sortPrompts(prompts);
  const header = ['id', 'industry', 'intent', 'market', 'lang', 'prompt'];
  const rows = [header.map(csvCell).join(',')];
  for (const p of sorted) {
    for (const lang of ['en', 'zh-CN']) {
      rows.push([p.id, p.industry, p.intent, p.market, lang, p.text[lang]].map(csvCell).join(','));
    }
  }
  return `${rows.join('\n')}\n`;
}

export function renderPromptsJsonl(prompts) {
  const sorted = sortPrompts(prompts);
  const lines = [];
  for (const p of sorted) {
    for (const lang of ['en', 'zh-CN']) {
      lines.push(JSON.stringify({
        id: p.id,
        industry: p.industry,
        intent: p.intent,
        market: p.market,
        lang,
        branded: p.intent === 'comparison' || p.intent === 'verification',
        prompt: p.text[lang],
      }));
    }
  }
  return `${lines.join('\n')}\n`;
}

export function renderScoringSheetCsv(prompts) {
  const rows = [];
  for (const p of sortPrompts(prompts)) {
    for (const lang of ['en', 'zh-CN']) {
      rows.push(scoringRow({ promptId: p.id, industry: p.industry, intent: p.intent, market: p.market, lang }));
    }
  }
  return scoringSheetCsv(rows);
}

const INTENT_ORDER = ['discovery', 'shortlist', 'comparison', 'verification'];

export function sortTemplates(templates) {
  return [...templates].sort((a, b) => INTENT_ORDER.indexOf(a.intent) - INTENT_ORDER.indexOf(b.intent) || a.id.localeCompare(b.id));
}

export function renderTemplatesCsv(templates) {
  const rows = [['id', 'intent', 'style', 'pool', 'lang', 'template'].join(',')];
  for (const t of sortTemplates(templates)) {
    const pool = t.intent === 'comparison' || t.intent === 'verification' ? 'branded' : 'unbranded';
    for (const lang of ['en', 'zh-CN']) {
      rows.push([t.id, t.intent, t.style, pool, lang, t.text[lang]].map(csvCell).join(','));
    }
  }
  return `${rows.join('\n')}\n`;
}

const mdCell = text => String(text).replaceAll('|', '\\|');

function renderTemplateTable(templates, lang) {
  const head = lang === 'en'
    ? ['| ID | Intent | Style | Template |', '| --- | --- | --- | --- |']
    : ['| 编号 | 意图 | 问法 | 模板 |', '| --- | --- | --- | --- |'];
  return [...head, ...sortTemplates(templates).map(t => `| \`${t.id}\` | \`${t.intent}\` | \`${t.style}\` | ${mdCell(t.text[lang])} |`)].join('\n');
}

const SLOT_NOTES_ZH = {
  category: '买家要选的东西，用名词短语，例如“扫地机器人”。供应商产地有影响时写进去（“中国的 PCBA 代工厂”）',
  market: '买家所在的市场，例如“美国”“国内”。不是供应商所在地',
  constraints: '来自买家调研、真正会改变推荐结果的要求：预算、认证、尺寸、电压、起订量、部署方式',
  brand: '目标品牌或公司名，按买家平时的写法',
  product: '目标品牌的一个具体产品、型号、套餐或核心服务线',
  competitors: '买家实际会拿来比较的具体竞品名（不能是目标品牌自己）',
  dimensions: '对比时重点看的方面',
  facts: '要核实的事项，用中性说法（“当前官方售价”），每一条都应在你的证据表里有答案',
};

function renderSlotTable(lang) {
  const head = lang === 'en'
    ? ['| Slot | Type | What to supply |', '| --- | --- | --- |']
    : ['| 槽位 | 类型 | 填什么 |', '| --- | --- | --- |'];
  const kind = k => (lang === 'en' ? (k === 'list' ? 'list (1-5 phrases)' : 'text') : (k === 'list' ? '列表（1-5 条短语）' : '文本'));
  return [...head, ...Object.entries(SLOTS).map(([slot, def]) => `| \`{${slot}}\` | ${kind(def.kind)} | ${mdCell(lang === 'en' ? def.description : SLOT_NOTES_ZH[slot])} |`)].join('\n');
}

const EXAMPLE_ROWS = ['disc-conversational', 'short-pick', 'comp-named', 'ver-evaluating'];

function renderExampleTable(example, lang) {
  const head = lang === 'en'
    ? ['| Template | Filled prompt |', '| --- | --- |']
    : ['| 模板 | 填好的提问 |', '| --- | --- |'];
  const rows = EXAMPLE_ROWS.map(id => example.prompts.find(p => p.template_id === id && p.lang === lang)).filter(Boolean);
  return [...head, ...rows.map(p => `| \`${p.template_id}\` | ${mdCell(p.prompt)} |`)].join('\n');
}

function renderSampleTableEn(prompts) {
  const sorted = sortPrompts(prompts);
  const samples = INDUSTRIES.map(ind => {
    const firstDisc = sorted.find(p => p.industry === ind.id && p.intent === 'discovery');
    const firstVer = sorted.find(p => p.industry === ind.id && p.intent === 'verification');
    return [
      `| \`${firstDisc.id}\` | ${ind.en} | \`${firstDisc.intent}\` | \`${firstDisc.market}\` | ${firstDisc.text.en.replaceAll('|', '\\|')} |`,
      `| \`${firstVer.id}\` | ${ind.en} | \`${firstVer.intent}\` | \`${firstVer.market}\` | ${firstVer.text.en.replaceAll('|', '\\|')} |`,
    ].join('\n');
  });
  return [
    '| ID | Industry | Intent | Market | English Prompt Sample |',
    '| --- | --- | --- | --- | --- |',
    ...samples,
  ].join('\n');
}

function renderSampleTableZh(prompts) {
  const sorted = sortPrompts(prompts);
  const samples = INDUSTRIES.map(ind => {
    const firstDisc = sorted.find(p => p.industry === ind.id && p.intent === 'discovery');
    const firstVer = sorted.find(p => p.industry === ind.id && p.intent === 'verification');
    return [
      `| \`${firstDisc.id}\` | ${ind.zh} | \`${firstDisc.intent}\` | \`${firstDisc.market}\` | ${firstDisc.text['zh-CN'].replaceAll('|', '\\|')} |`,
      `| \`${firstVer.id}\` | ${ind.zh} | \`${firstVer.intent}\` | \`${firstVer.market}\` | ${firstVer.text['zh-CN'].replaceAll('|', '\\|')} |`,
    ].join('\n');
  });
  return [
    '| 编号 | 行业 | 意图阶段 | 目标市场 | 中文提问示例 |',
    '| --- | --- | --- | --- | --- |',
    ...samples,
  ].join('\n');
}

export function renderReadmeEn(prompts, templates, example) {
  const scenarios = prompts.length;
  const totalPrompts = scenarios * 2;
  const indSummary = INDUSTRIES.map(ind => {
    const count = prompts.filter(p => p.industry === ind.id).length;
    return `- **${ind.en}** (\`${ind.id}\`): ${count} bilingual scenarios (${count * 2} prompts)`;
  }).join('\n');
  const unbranded = example.prompts.filter(p => !p.branded).length;

  return `<!-- GENERATED FILE: Do not edit directly. Edit data/prompts.json, data/templates.json, or examples/profile.example.json and run \`npm run render\`. -->

# geo-buyer-prompts

[English](./README.md) | [简体中文](./README.zh-CN.md)

A bilingual (\`en\` / \`zh-CN\`) **template library for buyer-to-AI prompts**: ${templates.length} brand-independent templates that you fill with your own category, market, and requirements, ${totalPrompts} hand-written reference prompts across 5 industries, and a reproducible **5-metric GEO scoring protocol**.

- **Templates**: [\`data/templates.json\`](./data/templates.json) · [\`data/templates.csv\`](./data/templates.csv) · [JSON Schema](./schemas/templates-v1.schema.json)
- **Brand profile**: [\`examples/profile.example.json\`](./examples/profile.example.json) · [JSON Schema](./schemas/profile-v1.schema.json)
- **Reference prompts**: [\`data/prompts.json\`](./data/prompts.json) · [\`data/prompts.csv\`](./data/prompts.csv) · [\`data/prompts.jsonl\`](./data/prompts.jsonl) · [JSON Schema](./schemas/prompts-v1.schema.json)
- **Scoring**: [\`rubrics/scoring-protocol.md\`](./rubrics/scoring-protocol.md) · [\`rubrics/scoring-sheet.csv\`](./rubrics/scoring-sheet.csv)

## Why Templates

Mention, Top-3, and the other GEO metrics are measured for one target brand. A fixed question about espresso machines says nothing about a brand that sells CRM software, so a fixed list can only be scored for the few categories it happens to name. Templates keep the wording fixed and let you supply the category, the market, and the requirements. Every generated prompt then applies to your brand, and runs stay comparable over time because the wording does not change.

## Quick Start

Requires Node.js 20 or newer; there are no dependencies to install.

\`\`\`bash
git clone https://github.com/fangxi-tech/geo-buyer-prompts.git
cd geo-buyer-prompts
cp examples/profile.example.json my-brand.json   # then edit it
node scripts/instantiate.mjs my-brand.json
\`\`\`

This writes \`out/<profile_id>/prompts.csv\`, \`prompts.jsonl\`, a \`scoring-sheet.csv\` with one row per prompt and repeat, and \`profile.snapshot.json\`, the exact profile the prompts came from. Use \`--langs zh-CN\` to generate only the language your buyers use, \`--repeats 5\` to change the number of repeats, and \`--out <dir>\` to choose the folder.

A profile holds either one \`constraints\` list or several named \`scenarios\`, each with its own requirement set. Every scenario is asked through all six unbranded templates, so two or three scenarios keep one lucky or unlucky requirement set from deciding the whole Mention and Top-3 result.

Every prompt id carries a short hash of the profile (\`${example.prompts[0].id}\`). Editing any requirement changes the hash, so results from different versions of a profile cannot be mixed by accident.

The bundled example profile produces ${example.prompts.length} prompts (${unbranded} unbranded, ${example.prompts.length - unbranded} branded); the full output is in [\`examples/instantiated/\`](./examples/instantiated/). Four of them:

${renderExampleTable(example, 'en')}

The script writes nothing if a slot is missing, a competitor is the target brand itself, or a category, market, or requirement names the target brand in any language's spelling. If the brand name is also a common word and the hit is a coincidence, pass \`--allow-brand-text\`.

## Templates

${renderTemplateTable(templates, 'en')}

Each intent has three styles (\`question\`, \`conversational\`, \`terse\`) that ask for the same thing in different words, so you can see how much an engine's answer depends on phrasing rather than on your brand.

Templates exist in English and Simplified Chinese. For another market language, translate the template text and keep the slot names; contributions are welcome.

## Slots

${renderSlotTable('en')}

- \`discovery\` and \`shortlist\` templates are **unbranded**: they never use \`{brand}\`, \`{product}\`, or \`{competitors}\`.
- \`comparison\` and \`verification\` templates are **branded** and use \`{brand}\` exactly once.
- Keep lists short. Real buyers state two or three requirements, not ten.
- Write requirements from buyer research, not from your own differentiators. To compare brands fairly, run them through the same category, market, and scenarios and change only the brand-specific fields.

## Reference Prompts

The ${scenarios} hand-written scenarios (${totalPrompts} prompts) show what decision-changing requirements look like in each industry: budget ceilings, regional voltage and plug standards, doorway or counter dimensions, certifications such as UL/CE/IATF 16949/NMPA/SOC 2, MOQ, and deployment boundaries. Use them as a checklist when you write your own \`constraints\` and \`facts\`. Each one names a specific category, so it is not meant to be scored for a brand outside that category.

${indSummary}

Every industry × intent cell holds **at least 3 paired scenarios**:

- **\`discovery\`** (unbranded, 0 \`{brand}\` placeholders): Open category discovery under explicit constraints.
- **\`shortlist\`** (unbranded, 0 \`{brand}\` placeholders): Explicit top-3 recommendation screening.
- **\`comparison\`** (branded, exactly 1 \`{brand}\` placeholder per language): Head-to-head comparison against category alternatives.
- **\`verification\`** (branded, exactly 1 \`{brand}\` placeholder per language): Fact-checking prices, model specs, certifications, and entity ownership.

${renderSampleTableEn(prompts)}

## Reproducible 5-Metric Scoring Protocol

Run each prompt **3 times per engine and language** in fresh sessions within 24 hours, archive verbatim answers and citation URLs, and score against a frozen target alias table and dated market-specific evidence sheet (see [\`rubrics/scoring-protocol.md\`](./rubrics/scoring-protocol.md)):

1. **Mention**: \`1\` for any target alias in answer prose (including warnings/criticism).
2. **Top-3**: \`1\` if target appears among the first 3 distinct affirmative recommendations in presentation order.
3. **First-Pick**: \`1\` only for an explicit preferred target or #1 ranked item (unordered bullet lists earn \`0\`).
4. **Description Accuracy**: \`verified_claims / checkable_claims\` (one claim = one subject, attribute, and value; \`NA\` when 0 checkable claims). Claims about attributes the evidence sheet does not cover are counted separately as \`unverifiable_claims\` and excluded from the ratio.
5. **Source Coverage**: \`cited_claims / checkable_claims\`, where an attached official or third-party source states the claim (\`NA\` when 0 checkable claims or the surface shows no sources).

> **Important**: Score unbranded runs (\`discovery\` / \`shortlist\`) and branded runs (\`comparison\` / \`verification\`) in **separate pools**, because branded prompts supply the target name.

Prompts generated from the templates all apply to the profile's brand. If you score the reference prompts directly, mark the ones outside your category \`NOT_APPLICABLE\`. The protocol also fixes how to count recommendations in grouped or tabular answers, how to aggregate repeats, and when to report a Wilson interval.

## Offline Validation & Zero-Drift CI

\`\`\`bash
npm test
\`\`\`

Runs \`node scripts/validate.mjs\` plus offline \`node:test\` unit tests. It checks the reference prompts (strict 5-key schema, at least 3 scenarios per industry × intent cell, ISO 3166-1 alpha-2 market codes, placeholder counts), the templates (allowed and required slots per intent, the same slots in both languages, three styles per intent), the example profile, and double-render idempotency with zero byte drift across every generated file.

## Maintainer & Related Resources

Maintained by [FANGXI](https://fangxi.tech/) (Shenzhen Fangxi Intelligent Technology Co., Ltd.), Shenzhen, China. FANGXI builds **GoEO** (white-hat GEO measurement and optimization) and **Eupalo** (AI market simulation); these templates and the scoring protocol are the open version of the question-bank method GoEO uses for baseline diagnosis.

- [geo-site-audit](https://github.com/fangxi-tech/geo-site-audit) · [awesome-geo-papers](https://github.com/fangxi-tech/awesome-geo-papers) · [FANGXI Hosted AI Brand Diagnosis](https://fangxi.tech/diagnosis/)

## License

[MIT](./LICENSE)
`;
}

export function renderReadmeZh(prompts, templates, example) {
  const scenarios = prompts.length;
  const totalPrompts = scenarios * 2;
  const indSummary = INDUSTRIES.map(ind => {
    const count = prompts.filter(p => p.industry === ind.id).length;
    return `- **${ind.zh}**（\`${ind.id}\`）：${count} 组双语对照场景（${count * 2} 条提问）`;
  }).join('\n');
  const unbranded = example.prompts.filter(p => !p.branded).length;

  return `<!-- GENERATED FILE: 请勿手工编辑。请修改 data/prompts.json、data/templates.json 或 examples/profile.example.json 后运行 \`npm run render\` 重新生成。 -->

# geo-buyer-prompts

[English](./README.md) | [简体中文](./README.zh-CN.md)

中英双语（\`en\` / \`zh-CN\`）的**买家向 AI 提问模板库**：${templates.length} 个与品牌无关的模板，由你填入自己的品类、市场和要求；外加覆盖 5 大行业的 ${totalPrompts} 条手写参考提问，以及一套可复现的 **GEO 五维打分协议**。

- **模板**：[\`data/templates.json\`](./data/templates.json) · [\`data/templates.csv\`](./data/templates.csv) · [JSON Schema](./schemas/templates-v1.schema.json)
- **品牌档案**：[\`examples/profile.example.json\`](./examples/profile.example.json) · [JSON Schema](./schemas/profile-v1.schema.json)
- **参考提问**：[\`data/prompts.json\`](./data/prompts.json) · [\`data/prompts.csv\`](./data/prompts.csv)（可直接导入 Excel / 飞书） · [\`data/prompts.jsonl\`](./data/prompts.jsonl) · [JSON Schema](./schemas/prompts-v1.schema.json)
- **打分**：[\`rubrics/scoring-protocol.md\`](./rubrics/scoring-protocol.md) · [\`rubrics/scoring-sheet.csv\`](./rubrics/scoring-sheet.csv)

## 为什么做成模板

提及率、前三率等 GEO 指标都是针对某一个目标品牌来算的。一条关于咖啡机的固定提问，对卖 CRM 软件的品牌毫无意义，所以固定题库只能给恰好属于那几个品类的品牌打分。模板把问法固定下来，品类、市场和要求由你来填，这样生成的每一条提问都适用于你的品牌；又因为问法不变，多次复测的结果可以直接对比。

## 快速开始

需要 Node.js 20 及以上版本，没有任何依赖需要安装。

\`\`\`bash
git clone https://github.com/fangxi-tech/geo-buyer-prompts.git
cd geo-buyer-prompts
cp examples/profile.example.json my-brand.json   # 然后按你的品牌修改
node scripts/instantiate.mjs my-brand.json
\`\`\`

脚本会生成 \`out/<profile_id>/prompts.csv\`、\`prompts.jsonl\`、一份每条提问每次重复各占一行的 \`scoring-sheet.csv\`，以及 \`profile.snapshot.json\`（生成这批提问所用的档案原样）。用 \`--langs zh-CN\` 可以只生成买家实际使用的语言，\`--repeats 5\` 调整重复次数，\`--out <目录>\` 指定输出位置。

档案里可以只写一组 \`constraints\`，也可以写多个带名字的 \`scenarios\`，每个场景有自己的一组要求。每个场景都会用全部六个无品牌模板各问一遍，所以写两三个场景，可以避免提及率和前三率被某一组恰好有利或不利的要求决定。

每条提问的编号里带有档案内容的短哈希（\`${example.prompts[0].id}\`）。只要改动任何一条要求，哈希就会变，不同版本档案的结果不会被误混在一起。

仓库自带的示例档案会生成 ${example.prompts.length} 条提问（无品牌 ${unbranded} 条，含品牌 ${example.prompts.length - unbranded} 条），完整输出见 [\`examples/instantiated/\`](./examples/instantiated/)。其中四条：

${renderExampleTable(example, 'zh-CN')}

如果缺少槽位、竞品里写了目标品牌自己，或者品类、市场、要求里出现了目标品牌名（任何一种语言的写法），脚本会报错并且不写出任何文件。如果品牌名恰好是个常用词、属于巧合，可以加 \`--allow-brand-text\`。

## 模板一览

${renderTemplateTable(templates, 'zh-CN')}

每类意图有三种问法（\`question\` 提问式、\`conversational\` 对话式、\`terse\` 简短式），问的是同一件事，用来观察 AI 的回答有多少取决于问法，而不是取决于你的品牌。

目前模板只有英文和简体中文。面向其他语言市场时，翻译模板文字并保留槽位名即可，欢迎贡献。

## 槽位说明

${renderSlotTable('zh-CN')}

- \`discovery\` 和 \`shortlist\` 模板是**无品牌**的，不会使用 \`{brand}\`、\`{product}\`、\`{competitors}\`。
- \`comparison\` 和 \`verification\` 模板是**含品牌**的，\`{brand}\` 恰好出现一次。
- 列表要短。真实买家只会说两三条要求，不会一口气列十条。
- 要求应来自买家调研，而不是自家的卖点。要公平比较多个品牌，请让它们使用相同的品类、市场和场景，只改品牌相关的字段。

## 参考提问

${scenarios} 组手写场景（${totalPrompts} 条提问）展示了各行业里真正会改变推荐结果的要求长什么样：预算上限、地区电压与插头制式、入户门或台面尺寸、UL/CE/IATF 16949/药监局备案/SOC 2 等认证、最小起订量、部署方式。写自己的 \`constraints\` 和 \`facts\` 时可以把它们当作对照清单。每条都指向一个具体品类，因此不适合拿来给品类之外的品牌打分。

${indSummary}

每个行业的每类意图**至少包含 3 组双语场景**：

- **\`discovery\`**（无品牌，禁止出现 \`{brand}\`）：带明确约束的开放式品类发现。
- **\`shortlist\`**（无品牌，禁止出现 \`{brand}\`）：显式要求给出前三推荐清单的初筛提问。
- **\`comparison\`**（含品牌，中英文各自精确包含 1 次 \`{brand}\`）：与同品类主流竞品的关键维度对标。
- **\`verification\`**（含品牌，中英文各自精确包含 1 次 \`{brand}\`）：核验现行售价、规格参数、安全认证与主体归属，专抓 AI 事实幻觉。

${renderSampleTableZh(prompts)}

## 可复现五维打分与抗波动协议

每个提问在 **24 小时内对每个 AI 引擎与语种使用独立新会话重复采样 3 次**，完整留存回答原文与引用链接，并对照冻结的目标别名表与带日期事实清单打分（详见 [\`rubrics/scoring-protocol.md\`](./rubrics/scoring-protocol.md)）：

1. **提及率（Mention）**：正文中出现任意目标品牌别名记 \`1\`（含负面提示或风险提及）。
2. **前三率（Top-3）**：出现在前 3 个明确**正向推荐**品牌顺位中记 \`1\`（仅作反面提醒不计入前三）。
3. **首推率（First-Pick）**：被明确指定为首选或有序排名第 1 记 \`1\`（无序列表排首位不记首推）。
4. **描述准确率（Description Accuracy）**：\`核验正确的原子陈述数 / 可核验陈述总数\`（一条陈述 = 一个主体、一个属性、一个取值；无任何可核验陈述记 \`NA\`）。证据表未覆盖的属性所对应的陈述单独计入 \`unverifiable_claims\`，不进入该比值。
5. **来源覆盖（Source Coverage）**：\`附带的官方或第三方来源明确写出该陈述的条数 / 可核验陈述总数\`（无可核验陈述或该平台不展示来源时记 \`NA\`）。

> **重要原则**：无品牌题池（\`discovery\` / \`shortlist\`）与含品牌题池（\`comparison\` / \`verification\`）**必须分开统计**，避免因提问自带品牌名虚高提及率。

由模板生成的提问全部适用于档案里的品牌。如果直接拿参考提问来打分，品类之外的题请标记为 \`NOT_APPLICABLE\`。协议同时规定了分组或表格式回答中推荐顺位的计法、重复采样的聚合方式，以及何时给出 Wilson 区间。

## 离线校验与零漂移 CI

\`\`\`bash
npm test
\`\`\`

执行 \`node scripts/validate.mjs\` 与 \`node:test\` 单元测试，校验内容包括：参考提问（精确 5 键 Schema、每个行业 × 意图格至少 3 组场景、ISO 3166-1 alpha-2 市场码、占位符数量）、模板（每类意图允许和必需的槽位、中英文使用相同槽位、每类意图三种问法齐全）、示例档案，以及两次渲染的幂等性和全部衍生文件的零字节漂移。

## 维护团队与相关资源

本项目由位于中国深圳的[深圳市方曦智能科技有限公司（方曦 FANGXI）](https://fangxi.tech/)维护。方曦的两条产品线是 **GoEO**（白帽 GEO 监测与优化）和 **Eupalo**（AI 市场仿真）；本模板库与打分协议是 GoEO 基线诊断所用问题库方法的开源版本。

- [geo-site-audit 开源体检工具](https://github.com/fangxi-tech/geo-site-audit) · [awesome-geo-papers 实证论文追踪库](https://github.com/fangxi-tech/awesome-geo-papers) · [方曦在线 AI 品牌诊断](https://fangxi.tech/diagnosis/)

## 开源协议

[MIT](./LICENSE)
`;
}

/** Generated file path (relative to the repo root) -> content. The single list both the writer and the drift check use. */
export function renderAll(prompts, templates, exampleProfile) {
  const example = renderInstantiated(exampleProfile, templates);
  if (example.errors.length) {
    throw new Error(`examples/profile.example.json cannot be instantiated:\n- ${example.errors.join('\n- ')}`);
  }
  return {
    'data/prompts.csv': renderPromptsCsv(prompts),
    'data/prompts.jsonl': renderPromptsJsonl(prompts),
    'data/templates.csv': renderTemplatesCsv(templates),
    'rubrics/scoring-sheet.csv': renderScoringSheetCsv(prompts),
    'examples/instantiated/prompts.csv': example.files['prompts.csv'],
    'examples/instantiated/prompts.jsonl': example.files['prompts.jsonl'],
    'examples/instantiated/scoring-sheet.csv': example.files['scoring-sheet.csv'],
    'examples/instantiated/profile.snapshot.json': example.files['profile.snapshot.json'],
    'README.md': renderReadmeEn(prompts, templates, example),
    'README.zh-CN.md': renderReadmeZh(prompts, templates, example),
  };
}

export async function loadSources(rootDir = ROOT) {
  const read = async rel => JSON.parse(await readFile(join(rootDir, rel), 'utf8'));
  return {
    prompts: await read('data/prompts.json'),
    templates: await read('data/templates.json'),
    exampleProfile: await read('examples/profile.example.json'),
  };
}

if (process.argv.includes('--write')) {
  const { prompts, templates, exampleProfile } = await loadSources();
  const rendered = renderAll(prompts, templates, exampleProfile);
  for (const [rel, content] of Object.entries(rendered)) {
    await mkdir(dirname(join(ROOT, rel)), { recursive: true });
    await writeFile(join(ROOT, rel), content, 'utf8');
  }
  console.log(`Rendered ${Object.keys(rendered).length} artifacts from ${prompts.length} reference scenarios and ${templates.length} templates.`);
}
