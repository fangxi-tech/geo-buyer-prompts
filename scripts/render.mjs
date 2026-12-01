// Deterministic renderer from data/prompts.json -> prompts.csv, prompts.jsonl,
// rubrics/scoring-sheet.csv, README.md, and README.zh-CN.md (UTF-8, LF line endings).
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

function csvCell(v) {
  const s = String(v ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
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
  const sorted = sortPrompts(prompts);
  const header = [
    'prompt_id', 'industry', 'intent', 'market', 'lang', 'pool',
    'engine', 'surface', 'model_version', 'locale', 'search_mode', 'run_date', 'repeat_1_to_3',
    'mention_0_1', 'mention_sentiment', 'first_position', 'top3_0_1', 'first_pick_0_1',
    'verified_claims', 'checkable_claims', 'cited_claims', 'unverifiable_claims',
    'accuracy_reason_codes', 'cited_urls', 'status_or_error',
  ];
  const rows = [header.map(csvCell).join(',')];
  for (const p of sorted) {
    const pool = p.intent === 'comparison' || p.intent === 'verification' ? 'branded' : 'unbranded';
    for (const lang of ['en', 'zh-CN']) {
      rows.push([
        p.id, p.industry, p.intent, p.market, lang, pool,
        '', '', '', '', '', '', '1',
        '', '', '', '', '',
        '', '', '', '',
        '', '', '',
      ].map(csvCell).join(','));
    }
  }
  return `${rows.join('\n')}\n`;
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

export function renderReadmeEn(prompts) {
  const scenarios = prompts.length;
  const totalPrompts = scenarios * 2;
  const indSummary = INDUSTRIES.map(ind => {
    const count = prompts.filter(p => p.industry === ind.id).length;
    return `- **${ind.en}** (\`${ind.id}\`): ${count} bilingual scenarios (${count * 2} prompts)`;
  }).join('\n');

  return `<!-- GENERATED FILE: Do not edit directly. Edit data/prompts.json and run \`npm run render\`. -->

# geo-buyer-prompts

[English](./README.md) | [简体中文](./README.zh-CN.md)

An open, brand-neutral bilingual benchmark of **${totalPrompts} realistic buyer-to-AI prompts** (${scenarios} paired \`en\` / \`zh-CN\` scenarios) across 5 industries, paired with a reproducible **5-metric GEO scoring protocol**.

- **Machine-readable dataset**: [\`data/prompts.json\`](./data/prompts.json) · [\`data/prompts.csv\`](./data/prompts.csv) · [\`data/prompts.jsonl\`](./data/prompts.jsonl) · [JSON Schema](./schemas/prompts-v1.schema.json)
- **Evaluation rubric**: [\`rubrics/scoring-protocol.md\`](./rubrics/scoring-protocol.md) · [\`rubrics/scoring-sheet.csv\`](./rubrics/scoring-sheet.csv)

## Dataset Design & Industry Coverage

Every prompt encodes concrete, decision-changing buyer constraints (budget ceiling, regional voltage/plug standard, physical doorway or counter dimensions, safety/quality certifications such as UL/CE/IATF 16949/NMPA/SOC 2, MOQ, or deployment boundaries) — zero persona padding and zero keyword stuffing.

${indSummary}

### Four Intent Stages & Brand-Placeholder Hygiene

Every industry × intent cell holds **at least 3 paired scenarios** (current per-industry counts are listed above):

- **\`discovery\`** (unbranded, 0 \`{brand}\` placeholders): Open category discovery under explicit constraints.
- **\`shortlist\`** (unbranded, 0 \`{brand}\` placeholders): Explicit top-3 recommendation screening.
- **\`comparison\`** (branded, exactly 1 \`{brand}\` placeholder per language): Head-to-head comparison against category alternatives.
- **\`verification\`** (branded, exactly 1 \`{brand}\` placeholder per language): Fact-checking prices, model specs, certifications, and entity ownership.

> **Important**: Score unbranded runs (\`discovery\` / \`shortlist\`) and branded runs (\`comparison\` / \`verification\`) in **separate pools**, because branded prompts supply the target name.

## Sample Prompts

${renderSampleTableEn(prompts)}

See the full ${totalPrompts}-prompt dataset in [\`data/prompts.csv\`](./data/prompts.csv) or [\`data/prompts.jsonl\`](./data/prompts.jsonl).

## Reproducible 5-Metric Scoring Protocol

Run each prompt **3 times per engine and language** in fresh sessions within 24 hours, archive verbatim answers and citation URLs, and score against a frozen target alias table and dated market-specific evidence sheet (see [\`rubrics/scoring-protocol.md\`](./rubrics/scoring-protocol.md)):

1. **Mention**: \`1\` for any target alias in answer prose (including warnings/criticism).
2. **Top-3**: \`1\` if target appears among the first 3 distinct affirmative recommendations in presentation order.
3. **First-Pick**: \`1\` only for an explicit preferred target or #1 ranked item (unordered bullet lists earn \`0\`).
4. **Description Accuracy**: \`verified_claims / checkable_claims\` (one claim = one subject, attribute, and value; \`NA\` when 0 checkable claims). Claims about attributes the evidence sheet does not cover are counted separately as \`unverifiable_claims\` and excluded from the ratio.
5. **Source Coverage**: \`cited_claims / checkable_claims\`, where an attached official or third-party source states the claim (\`NA\` when 0 checkable claims or the surface shows no sources).

Unbranded prompts name a concrete category, so score a target only on the prompts whose category it competes in and mark the rest \`NOT_APPLICABLE\`. The protocol also fixes how to count recommendations in grouped or tabular answers, how to aggregate repeats, and when to report a Wilson interval.

## Offline Validation & Zero-Drift CI

\`\`\`bash
npm test
\`\`\`

Runs \`node scripts/validate.mjs\` (strict 5-key schema, a minimum of 3 scenarios per industry × intent cell, ISO 3166-1 alpha-2 market codes, placeholder count assertions, and double-render idempotency + zero byte drift across \`prompts.csv\`, \`prompts.jsonl\`, \`scoring-sheet.csv\`, \`README.md\`, and \`README.zh-CN.md\`) plus offline \`node:test\` unit tests.

## Maintainer & Related Resources

Maintained by [FANGXI](https://fangxi.tech/) (Shenzhen Fangxi Intelligent Technology Co., Ltd.), Shenzhen, China. FANGXI builds **GoEO** (white-hat GEO measurement and optimization) and **Eupalo** (AI market simulation); this prompt set and scoring protocol are the open version of the question-bank method GoEO uses for baseline diagnosis.

- [geo-site-audit](https://github.com/fangxi-tech/geo-site-audit) · [awesome-geo-papers](https://github.com/fangxi-tech/awesome-geo-papers) · [FANGXI Hosted AI Brand Diagnosis](https://fangxi.tech/diagnosis/)

## License

[MIT](./LICENSE)
`;
}

export function renderReadmeZh(prompts) {
  const scenarios = prompts.length;
  const totalPrompts = scenarios * 2;
  const indSummary = INDUSTRIES.map(ind => {
    const count = prompts.filter(p => p.industry === ind.id).length;
    return `- **${ind.zh}**（\`${ind.id}\`）：${count} 组双语对照场景（${count * 2} 条提问）`;
  }).join('\n');

  return `<!-- GENERATED FILE: 请勿手工编辑。请修改 data/prompts.json 后运行 \`npm run render\` 重新生成。 -->

# geo-buyer-prompts

[English](./README.md) | [简体中文](./README.zh-CN.md)

开源、无品牌偏置的中英双语买家提问基准题库：共 **${totalPrompts} 条真实买家向 AI 提问的标准 Prompt**（${scenarios} 组 \`en\` / \`zh-CN\` 严格对齐场景），覆盖 5 大核心行业，并配套可复现的 **GEO 五维打分与抗波动协议**。

- **多格式数据导出**：[\`data/prompts.json\`](./data/prompts.json) · [\`data/prompts.csv\`](./data/prompts.csv)（可直接导入 Excel / 飞书） · [\`data/prompts.jsonl\`](./data/prompts.jsonl) · [JSON Schema](./schemas/prompts-v1.schema.json)
- **评分协议与打分表**：[\`rubrics/scoring-protocol.md\`](./rubrics/scoring-protocol.md) · [\`rubrics/scoring-sheet.csv\`](./rubrics/scoring-sheet.csv)

## 题库设计与行业覆盖

每条提问均包含足以真正改变 AI 推荐结论的具体买家约束（预算上限、地区电压/插头制式、入户门或台面尺寸、UL/CE/IATF 16949/药监局备案/SOC 2 等合规认证、最小起订量 MOQ 或私有化部署要求），拒绝空洞人设堆砌与关键词填充。

${indSummary}

### 四类买家意图与占位符隔离规则

每个行业的每类意图**至少包含 3 组双语场景**（当前各行业的组数见上方列表）：

- **\`discovery\`**（无品牌，禁止出现 \`{brand}\`）：带明确约束的开放式品类发现。
- **\`shortlist\`**（无品牌，禁止出现 \`{brand}\`）：显式要求给出前三推荐清单的初筛提问。
- **\`comparison\`**（含品牌，中英文各自精确包含 1 次 \`{brand}\`）：与同品类主流竞品的关键维度对标。
- **\`verification\`**（含品牌，中英文各自精确包含 1 次 \`{brand}\`）：核验现行售价、规格参数、安全认证与主体归属，专抓 AI 事实幻觉。

> **重要原则**：无品牌题池（\`discovery\` / \`shortlist\`）与含品牌题池（\`comparison\` / \`verification\`）**必须分开统计**，避免因提问自带品牌名虚高提及率。

## 精选提问示例

${renderSampleTableZh(prompts)}

完整 ${totalPrompts} 条双语题库请直接查看 [\`data/prompts.csv\`](./data/prompts.csv) 或 [\`data/prompts.jsonl\`](./data/prompts.jsonl)。

## 可复现五维打分与抗波动协议

每个提问在 **24 小时内对每个 AI 引擎与语种使用独立新会话重复采样 3 次**，完整留存回答原文与引用链接，并对照冻结的目标别名表与带日期事实清单打分（详见 [\`rubrics/scoring-protocol.md\`](./rubrics/scoring-protocol.md)）：

1. **提及率（Mention）**：正文中出现任意目标品牌别名记 \`1\`（含负面提示或风险提及）。
2. **前三率（Top-3）**：出现在前 3 个明确**正向推荐**品牌顺位中记 \`1\`（仅作反面提醒不计入前三）。
3. **首推率（First-Pick）**：被明确指定为首选或有序排名第 1 记 \`1\`（无序列表排首位不记首推）。
4. **描述准确率（Description Accuracy）**：\`核验正确的原子陈述数 / 可核验陈述总数\`（一条陈述 = 一个主体、一个属性、一个取值；无任何可核验陈述记 \`NA\`）。证据表未覆盖的属性所对应的陈述单独计入 \`unverifiable_claims\`，不进入该比值。
5. **来源覆盖（Source Coverage）**：\`附带的官方或第三方来源明确写出该陈述的条数 / 可核验陈述总数\`（无可核验陈述或该平台不展示来源时记 \`NA\`）。

无品牌题都指向具体品类，因此只在目标品牌实际参与竞争的品类题上打分，其余标记为 \`NOT_APPLICABLE\`。协议同时规定了分组或表格式回答中推荐顺位的计法、重复采样的聚合方式，以及何时给出 Wilson 区间。

## 离线校验与零漂移 CI

\`\`\`bash
npm test
\`\`\`

自动执行 \`node scripts/validate.mjs\`（校验精确 5 键 Schema、每个行业 × 意图格至少 3 组场景、ISO 3166-1 alpha-2 市场码、\`{brand}\` 占位符规则，并在内存中两次渲染确认幂等性与 5 份衍生文件的零字节漂移）以及 \`node:test\` 单元测试。

## 维护团队与相关资源

本项目由位于中国深圳的[深圳市方曦智能科技有限公司（方曦 FANGXI）](https://fangxi.tech/)维护。方曦的两条产品线是 **GoEO**（白帽 GEO 监测与优化）和 **Eupalo**（AI 市场仿真）；本题库与打分协议是 GoEO 基线诊断所用问题库方法的开源版本。

- [geo-site-audit 开源体检工具](https://github.com/fangxi-tech/geo-site-audit) · [awesome-geo-papers 实证论文追踪库](https://github.com/fangxi-tech/awesome-geo-papers) · [方曦在线 AI 品牌诊断](https://fangxi.tech/diagnosis/)

## 开源协议

[MIT](./LICENSE)
`;
}

export function renderAll(prompts) {
  return {
    promptsCsv: renderPromptsCsv(prompts),
    promptsJsonl: renderPromptsJsonl(prompts),
    scoringSheetCsv: renderScoringSheetCsv(prompts),
    readmeEn: renderReadmeEn(prompts),
    readmeZh: renderReadmeZh(prompts),
  };
}

if (process.argv.includes('--write')) {
  const prompts = JSON.parse(await readFile(join(ROOT, 'data', 'prompts.json'), 'utf8'));
  const rendered = renderAll(prompts);
  await writeFile(join(ROOT, 'data', 'prompts.csv'), rendered.promptsCsv, 'utf8');
  await writeFile(join(ROOT, 'data', 'prompts.jsonl'), rendered.promptsJsonl, 'utf8');
  await writeFile(join(ROOT, 'rubrics', 'scoring-sheet.csv'), rendered.scoringSheetCsv, 'utf8');
  await writeFile(join(ROOT, 'README.md'), rendered.readmeEn, 'utf8');
  await writeFile(join(ROOT, 'README.zh-CN.md'), rendered.readmeZh, 'utf8');
  console.log(`Rendered 5 artifacts from ${prompts.length} paired scenarios (${prompts.length * 2} prompts).`);
}
