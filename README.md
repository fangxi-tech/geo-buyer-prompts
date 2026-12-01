<!-- GENERATED FILE: Do not edit directly. Edit data/prompts.json and run `npm run render`. -->

# geo-buyer-prompts

[English](./README.md) | [简体中文](./README.zh-CN.md)

An open, brand-neutral bilingual benchmark of **120 realistic buyer-to-AI prompts** (60 paired `en` / `zh-CN` scenarios) across 5 industries, paired with a reproducible **5-metric GEO scoring protocol**.

- **Machine-readable dataset**: [`data/prompts.json`](./data/prompts.json) · [`data/prompts.csv`](./data/prompts.csv) · [`data/prompts.jsonl`](./data/prompts.jsonl) · [JSON Schema](./schemas/prompts-v1.schema.json)
- **Evaluation rubric**: [`rubrics/scoring-protocol.md`](./rubrics/scoring-protocol.md) · [`rubrics/scoring-sheet.csv`](./rubrics/scoring-sheet.csv)

## Dataset Design & Industry Coverage

Every prompt encodes concrete, decision-changing buyer constraints (budget ceiling, regional voltage/plug standard, physical doorway or counter dimensions, safety/quality certifications such as UL/CE/IATF 16949/NMPA/SOC 2, MOQ, or deployment boundaries) — zero persona padding and zero keyword stuffing.

- **Global Export & Cross-Border** (`global-export`): 12 bilingual scenarios (24 prompts)
- **Consumer Brands & Appliances** (`consumer`): 12 bilingual scenarios (24 prompts)
- **Beauty & Personal Care** (`beauty`): 12 bilingual scenarios (24 prompts)
- **Manufacturing & Industrial OEM** (`manufacturing`): 12 bilingual scenarios (24 prompts)
- **B2B Enterprise Software & Services** (`b2b-saas`): 12 bilingual scenarios (24 prompts)

### Four Intent Stages & Brand-Placeholder Hygiene

Every industry × intent cell holds **at least 3 paired scenarios** (current per-industry counts are listed above):

- **`discovery`** (unbranded, 0 `{brand}` placeholders): Open category discovery under explicit constraints.
- **`shortlist`** (unbranded, 0 `{brand}` placeholders): Explicit top-3 recommendation screening.
- **`comparison`** (branded, exactly 1 `{brand}` placeholder per language): Head-to-head comparison against category alternatives.
- **`verification`** (branded, exactly 1 `{brand}` placeholder per language): Fact-checking prices, model specs, certifications, and entity ownership.

> **Important**: Score unbranded runs (`discovery` / `shortlist`) and branded runs (`comparison` / `verification`) in **separate pools**, because branded prompts supply the target name.

## Sample Prompts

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

See the full 120-prompt dataset in [`data/prompts.csv`](./data/prompts.csv) or [`data/prompts.jsonl`](./data/prompts.jsonl).

## Reproducible 5-Metric Scoring Protocol

Run each prompt **3 times per engine and language** in fresh sessions within 24 hours, archive verbatim answers and citation URLs, and score against a frozen target alias table and dated market-specific evidence sheet (see [`rubrics/scoring-protocol.md`](./rubrics/scoring-protocol.md)):

1. **Mention**: `1` for any target alias in answer prose (including warnings/criticism).
2. **Top-3**: `1` if target appears among the first 3 distinct affirmative recommendations in presentation order.
3. **First-Pick**: `1` only for an explicit preferred target or #1 ranked item (unordered bullet lists earn `0`).
4. **Description Accuracy**: `verified_claims / checkable_claims` (one claim = one subject, attribute, and value; `NA` when 0 checkable claims). Claims about attributes the evidence sheet does not cover are counted separately as `unverifiable_claims` and excluded from the ratio.
5. **Source Coverage**: `cited_claims / checkable_claims`, where an attached official or third-party source states the claim (`NA` when 0 checkable claims or the surface shows no sources).

Unbranded prompts name a concrete category, so score a target only on the prompts whose category it competes in and mark the rest `NOT_APPLICABLE`. The protocol also fixes how to count recommendations in grouped or tabular answers, how to aggregate repeats, and when to report a Wilson interval.

## Offline Validation & Zero-Drift CI

```bash
npm test
```

Runs `node scripts/validate.mjs` (strict 5-key schema, a minimum of 3 scenarios per industry × intent cell, ISO 3166-1 alpha-2 market codes, placeholder count assertions, and double-render idempotency + zero byte drift across `prompts.csv`, `prompts.jsonl`, `scoring-sheet.csv`, `README.md`, and `README.zh-CN.md`) plus offline `node:test` unit tests.

## Maintainer & Related Resources

Maintained by [FANGXI](https://fangxi.tech/) (Shenzhen Fangxi Intelligent Technology Co., Ltd.), Shenzhen, China. FANGXI builds **GoEO** (white-hat GEO measurement and optimization) and **Eupalo** (AI market simulation); this prompt set and scoring protocol are the open version of the question-bank method GoEO uses for baseline diagnosis.

- [geo-site-audit](https://github.com/fangxi-tech/geo-site-audit) · [awesome-geo-papers](https://github.com/fangxi-tech/awesome-geo-papers) · [FANGXI Hosted AI Brand Diagnosis](https://fangxi.tech/diagnosis/)

## License

[MIT](./LICENSE)
