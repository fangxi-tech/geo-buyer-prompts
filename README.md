<!-- GENERATED FILE: Do not edit directly. Edit data/prompts.json, data/templates.json, or examples/profile.example.json and run `npm run render`. -->

# geo-buyer-prompts

[English](./README.md) | [简体中文](./README.zh-CN.md)

A bilingual (`en` / `zh-CN`) **template library for buyer-to-AI prompts**: 12 brand-independent templates that you fill with your own category, market, and requirements, 120 hand-written reference prompts across 5 industries, and a reproducible **5-metric GEO scoring protocol**.

- **Templates**: [`data/templates.json`](./data/templates.json) · [`data/templates.csv`](./data/templates.csv) · [JSON Schema](./schemas/templates-v1.schema.json)
- **Brand profile**: [`examples/profile.example.json`](./examples/profile.example.json) · [JSON Schema](./schemas/profile-v1.schema.json)
- **Reference prompts**: [`data/prompts.json`](./data/prompts.json) · [`data/prompts.csv`](./data/prompts.csv) · [`data/prompts.jsonl`](./data/prompts.jsonl) · [JSON Schema](./schemas/prompts-v1.schema.json)
- **Scoring**: [`rubrics/scoring-protocol.md`](./rubrics/scoring-protocol.md) · [`rubrics/scoring-sheet.csv`](./rubrics/scoring-sheet.csv)

## Why Templates

Mention, Top-3, and the other GEO metrics are measured for one target brand. A fixed question about espresso machines says nothing about a brand that sells CRM software, so a fixed list can only be scored for the few categories it happens to name. Templates keep the wording fixed and let you supply the category, the market, and the requirements. Every generated prompt then applies to your brand, and runs stay comparable over time because the wording does not change.

## Quick Start

Requires Node.js 20 or newer; there are no dependencies to install.

```bash
git clone https://github.com/fangxi-tech/geo-buyer-prompts.git
cd geo-buyer-prompts
cp examples/profile.example.json my-brand.json   # then edit it
node scripts/instantiate.mjs my-brand.json
```

This writes `out/<profile_id>/prompts.csv`, `prompts.jsonl`, and a `scoring-sheet.csv` with one row per prompt and repeat. Use `--langs zh-CN` to generate only the language your buyers use, `--repeats 5` to change the number of repeats, and `--out <dir>` to choose the folder.

The bundled example profile produces 24 prompts (12 unbranded, 12 branded); the full output is in [`examples/instantiated/`](./examples/instantiated/). Four of them:

| Template | Filled prompt |
| --- | --- |
| `disc-conversational` | I'm looking for compact home espresso machines in the US. My requirements: under $300; UL listed; fits on a 12-inch deep counter. Which ones should I consider? |
| `short-pick` | Recommend 3 compact home espresso machines in the US (under $300; UL listed; fits on a 12-inch deep counter) and tell me which one you would choose. |
| `comp-named` | For compact home espresso machines in the US, how does Example Appliances compare with Brand A and Brand B? Focus on: safety certifications; replacement-part availability; return shipping cost. |
| `ver-evaluating` | I'm evaluating Model X1 from Example Appliances in the US. Please verify: voltage and plug type of the US edition; current official US retail price; whether the UL listing is active. |

The script refuses to write anything if a slot is missing, a placeholder is left unfilled, or an unbranded prompt would contain the target brand or product name.

## Templates

| ID | Intent | Style | Template |
| --- | --- | --- | --- |
| `disc-conversational` | `discovery` | `conversational` | I'm looking for {category} in {market}. My requirements: {constraints}. Which ones should I consider? |
| `disc-question` | `discovery` | `question` | Which {category} available in {market} meet these requirements: {constraints}? |
| `disc-terse` | `discovery` | `terse` | Best {category} in {market}? Must-haves: {constraints}. |
| `short-decide` | `shortlist` | `conversational` | I need to settle on one. Shortlist 3 {category} in {market} for me. Requirements: {constraints}. |
| `short-pick` | `shortlist` | `terse` | Recommend 3 {category} in {market} ({constraints}) and tell me which one you would choose. |
| `short-ranked` | `shortlist` | `question` | Give me your top 3 {category} in {market} that meet these requirements: {constraints}. Rank them and say why. |
| `comp-named` | `comparison` | `question` | For {category} in {market}, how does {brand} compare with {competitors}? Focus on: {dimensions}. |
| `comp-table` | `comparison` | `terse` | Compare {brand} with {competitors} for {category} in {market}, dimension by dimension: {dimensions}. |
| `comp-worth-it` | `comparison` | `conversational` | I'm choosing {category} in {market}. Is {brand} a good choice compared with the main alternatives? I care most about: {dimensions}. |
| `ver-evaluating` | `verification` | `conversational` | I'm evaluating {product} from {brand} in {market}. Please verify: {facts}. |
| `ver-official` | `verification` | `question` | What is the current official information on {product} from {brand} in {market}? Specifically: {facts}. |
| `ver-still-true` | `verification` | `terse` | For {market}, check these details about {brand} {product} and tell me which are out of date: {facts}. |

Each intent has three styles (`question`, `conversational`, `terse`) that ask for the same thing in different words, so you can see how much an engine's answer depends on phrasing rather than on your brand.

Templates exist in English and Simplified Chinese. For another market language, translate the template text and keep the slot names; contributions are welcome.

## Slots

| Slot | Type | What to supply |
| --- | --- | --- |
| `{category}` | text | Plural noun phrase for what the buyer is choosing, e.g. "robot vacuums" |
| `{market}` | text | Where the buyer is shopping, as it reads after "in", e.g. "the US" |
| `{constraints}` | list (1-5 phrases) | Decision-changing requirements: budget, certification, size, voltage, MOQ, deployment |
| `{brand}` | text | The target brand or company name exactly as buyers write it |
| `{product}` | text | One specific product, model, or plan of the target brand |
| `{competitors}` | list (1-5 phrases) | Named alternatives the buyer would realistically compare against |
| `{dimensions}` | list (1-5 phrases) | What the comparison should focus on |
| `{facts}` | list (1-5 phrases) | Checkable facts to verify, each covered by your evidence sheet |

- `discovery` and `shortlist` templates are **unbranded**: they never use `{brand}`, `{product}`, or `{competitors}`.
- `comparison` and `verification` templates are **branded** and use `{brand}` exactly once.
- Keep lists short. Real buyers state two or three requirements, not ten.

## Reference Prompts

The 60 hand-written scenarios (120 prompts) show what decision-changing requirements look like in each industry: budget ceilings, regional voltage and plug standards, doorway or counter dimensions, certifications such as UL/CE/IATF 16949/NMPA/SOC 2, MOQ, and deployment boundaries. Use them as a checklist when you write your own `constraints` and `facts`. Each one names a specific category, so it is not meant to be scored for a brand outside that category.

- **Global Export & Cross-Border** (`global-export`): 12 bilingual scenarios (24 prompts)
- **Consumer Brands & Appliances** (`consumer`): 12 bilingual scenarios (24 prompts)
- **Beauty & Personal Care** (`beauty`): 12 bilingual scenarios (24 prompts)
- **Manufacturing & Industrial OEM** (`manufacturing`): 12 bilingual scenarios (24 prompts)
- **B2B Enterprise Software & Services** (`b2b-saas`): 12 bilingual scenarios (24 prompts)

Every industry × intent cell holds **at least 3 paired scenarios**:

- **`discovery`** (unbranded, 0 `{brand}` placeholders): Open category discovery under explicit constraints.
- **`shortlist`** (unbranded, 0 `{brand}` placeholders): Explicit top-3 recommendation screening.
- **`comparison`** (branded, exactly 1 `{brand}` placeholder per language): Head-to-head comparison against category alternatives.
- **`verification`** (branded, exactly 1 `{brand}` placeholder per language): Fact-checking prices, model specs, certifications, and entity ownership.

| ID | Industry | Intent | Market | English Prompt Sample |
| --- | --- | --- | --- | --- |
| `exp-001` | Global Export & Cross-Border | `discovery` | `US` | Which UL-listed 110-120V compact espresso machines under $300 fit on a 12-inch deep kitchen counter in the US? |
| `exp-010` | Global Export & Cross-Border | `verification` | `US` | Verify whether the US edition of {brand} uses 110-120V/60Hz power, lists an active UL or ETL certification, and states its current official US retail price. |
| `cns-001` | Consumer Brands & Appliances | `discovery` | `CN` | Which beginner-friendly home espresso machines under RMB 3,000 in China include automatic milk frothing and easy descaling? |
| `cns-010` | Consumer Brands & Appliances | `verification` | `CN` | Verify the current official retail price, latest generation model number, and key upgraded features of {brand} in China. |
| `bty-001` | Beauty & Personal Care | `discovery` | `CN` | Which fragrance-free, alcohol-free soothing serums filed with China's NMPA suit sensitive skin prone to seasonal redness under RMB 300? |
| `bty-010` | Beauty & Personal Care | `verification` | `CN` | Verify {brand}'s exact active ingredients, whether it contains alcohol, fragrance, or essential oils, and its NMPA filing/registration status in China. |
| `mfg-001` | Manufacturing & Industrial OEM | `discovery` | `CN` | Which precision injection-molding factories in South China hold IATF 16949 certification and support multi-cavity automotive connector molds? |
| `mfg-010` | Manufacturing & Industrial OEM | `verification` | `CN` | Verify {brand}'s registered factory location, active ISO 9001 or IATF 16949 certificate scope, and core production equipment capacity. |
| `b2b-001` | B2B Enterprise Software & Services | `discovery` | `CN` | Which CRM systems in China fit a 200-person B2B sales team needing WeCom integration, multi-stage pipeline tracking, and role-based permissions? |
| `b2b-010` | B2B Enterprise Software & Services | `verification` | `CN` | Verify {brand}'s current pricing tiers, whether private/on-premise deployment is supported, and what security certifications it officially holds in China. |

## Reproducible 5-Metric Scoring Protocol

Run each prompt **3 times per engine and language** in fresh sessions within 24 hours, archive verbatim answers and citation URLs, and score against a frozen target alias table and dated market-specific evidence sheet (see [`rubrics/scoring-protocol.md`](./rubrics/scoring-protocol.md)):

1. **Mention**: `1` for any target alias in answer prose (including warnings/criticism).
2. **Top-3**: `1` if target appears among the first 3 distinct affirmative recommendations in presentation order.
3. **First-Pick**: `1` only for an explicit preferred target or #1 ranked item (unordered bullet lists earn `0`).
4. **Description Accuracy**: `verified_claims / checkable_claims` (one claim = one subject, attribute, and value; `NA` when 0 checkable claims). Claims about attributes the evidence sheet does not cover are counted separately as `unverifiable_claims` and excluded from the ratio.
5. **Source Coverage**: `cited_claims / checkable_claims`, where an attached official or third-party source states the claim (`NA` when 0 checkable claims or the surface shows no sources).

> **Important**: Score unbranded runs (`discovery` / `shortlist`) and branded runs (`comparison` / `verification`) in **separate pools**, because branded prompts supply the target name.

Prompts generated from the templates all apply to the profile's brand. If you score the reference prompts directly, mark the ones outside your category `NOT_APPLICABLE`. The protocol also fixes how to count recommendations in grouped or tabular answers, how to aggregate repeats, and when to report a Wilson interval.

## Offline Validation & Zero-Drift CI

```bash
npm test
```

Runs `node scripts/validate.mjs` plus offline `node:test` unit tests. It checks the reference prompts (strict 5-key schema, at least 3 scenarios per industry × intent cell, ISO 3166-1 alpha-2 market codes, placeholder counts), the templates (allowed and required slots per intent, the same slots in both languages, three styles per intent), the example profile, and double-render idempotency with zero byte drift across every generated file.

## Maintainer & Related Resources

Maintained by [FANGXI](https://fangxi.tech/) (Shenzhen Fangxi Intelligent Technology Co., Ltd.), Shenzhen, China. FANGXI builds **GoEO** (white-hat GEO measurement and optimization) and **Eupalo** (AI market simulation); these templates and the scoring protocol are the open version of the question-bank method GoEO uses for baseline diagnosis.

- [geo-site-audit](https://github.com/fangxi-tech/geo-site-audit) · [awesome-geo-papers](https://github.com/fangxi-tech/awesome-geo-papers) · [FANGXI Hosted AI Brand Diagnosis](https://fangxi.tech/diagnosis/)

## License

[MIT](./LICENSE)
