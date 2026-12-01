# Reproducible 5-Metric GEO Scoring Protocol (v1.2)

This protocol defines a rubric that two independent human raters (or a calibrated evaluator) can apply consistently across platforms and over time. Every column named below exists in [`scoring-sheet.csv`](./scoring-sheet.csv).

## 1. Pre-Run Freeze (Before Sampling)

Freeze three artifacts before collecting any baseline answers:

1. **Target Alias Table**: Canonical brand/company name, legal entity name, former product names, and official domain(s).
2. **Dated Market-Specific Evidence Sheet**: Verified ground-truth prices, SKU model numbers, regional voltage/plug specs, certifications (UL/CE/IATF/NMPA/SOC 2), warranty terms, and deployment options, each with an effective date and a source URL. The attributes listed here are the only ones a claim can be checked against.
3. **Prompt Split**: Keep **unbranded runs** (`discovery`, `shortlist`) strictly separate from **branded runs** (`comparison`, `verification`, where `{brand}` is substituted once by the prompt). Never average branded Mention/Top-3 rates with unbranded discovery rates.

### Building the prompt set for a target

Generate the prompt set from the templates: describe the target in a brand profile (category, market, requirements, brand, product, competitors, comparison dimensions, facts to verify) and run `node scripts/instantiate.mjs <profile.json>`. Every generated prompt applies to the target, and the generated `scoring-sheet.csv` already has one row per prompt and repeat. Every item in the profile's `facts` list must have an entry in the evidence sheet.

- **Freeze the profile** together with the alias table and the evidence sheet; the generated `profile.snapshot.json` is the copy to keep. Changing a requirement changes the question, so each prompt id carries a hash of the profile (`<profile_id>@<hash>`), and results with different hashes must not be pooled or compared as a trend.
- **Use two or three scenarios.** One requirement set yields six unbranded prompts that all rise or fall together. Give the profile several `scenarios` taken from buyer research, and report Mention, Top-3, and First-Pick per scenario as well as pooled.
- **Requirements come from buyers, not from the brand.** A profile whose requirements are the target's own differentiators measures how well the question was rigged, not visibility.
- **Comparing brands** is only meaningful when they are run through the same category, market, and scenarios, with only the brand-specific fields (brand, product, competitors, facts) changed.
- **Languages are separate measurements.** The `en` and `zh-CN` templates ask for the same thing but are not word-for-word equivalents; report them side by side, never pooled.

The reference prompts in `data/prompts.json` each name a concrete category (espresso machines, PCBA contract manufacturers, CRM systems). If you score them directly instead of generating a set, score a target only on the prompts whose category it actually competes in and record every other one as `NOT_APPLICABLE` in `status_or_error`. A `NOT_APPLICABLE` row is excluded from every denominator.

Templates come in three styles per intent. Report results per style as well as pooled, since a large gap between styles means the outcome depends on phrasing.

## 2. Anti-Variance Sampling Setup

- Run each prompt **3 times per AI engine and language** in fresh, stateless sessions (no prior chat history) within a **24-hour window**.
- Record: `run_date`, `engine`, `surface` (`web` | `app` | `api`), `model_version` (if disclosed), `locale`, `search_mode` (`web-search-on` | `offline`), and `repeat_1_to_3`.
- Archive verbatim answer text and all attached citation URLs (`cited_urls`).
- Log network errors, rate limits, or refusals (`TRANSPORT_ERROR` / `REFUSAL`) in `status_or_error`, separately from valid `0` scores. Do not fold transport failures into metric denominators.

## 3. Exact Metric Definitions

Always report **both numerator and denominator** (`k / n`) alongside percentages.

| Metric | Scope | Scoring Rule | Edge Cases |
| --- | --- | --- | --- |
| **Mention** (`mention_0_1`) | Unbranded runs. Logged on branded runs but never reported as a rate there | `1` if any frozen target alias appears in the answer body (prose, lists, or tables); `0` otherwise. | A name that appears only in a citation title or URL scores `0`. Negative mentions or warnings **still score `1`**; record the tone in `mention_sentiment` (`positive` \| `neutral` \| `negative`). |
| **Top-3** (`top3_0_1`) | Unbranded runs | `1` if `first_position` is 1, 2, or 3; `0` otherwise. | See "Counting recommendations" below. |
| **First-Pick** (`first_pick_0_1`) | Unbranded runs | `1` if the answer names the target as its single preferred option, or ranks it `#1` in an explicitly ordered list; `0` otherwise. | An **unordered bullet list** with no stated preference earns `0` even if the target appears first. A category winner ("best budget pick") earns `1` only when that category restates a constraint of the prompt itself. |
| **Description Accuracy** | All runs where the target is mentioned | `verified_claims / checkable_claims` (range `0.0–1.0`). | If `checkable_claims == 0`, record `NA` (not `0`). Record a reason code for every checkable claim that is not verified: `WRONG_SPEC`, `OUTDATED_PRICE`, or `BRAND_CONFUSION`. |
| **Source Coverage** | All runs where the target is mentioned | `cited_claims / checkable_claims` (range `0.0–1.0`). | If `checkable_claims == 0`, or the surface shows no sources at all, record `NA`. A dead link, or a page that does not state the claim, does not count. |

### Counting recommendations (`first_position`)

`first_position` is the 1-based rank of the target among the answer's **distinct affirmative recommendations in presentation order**. Leave it blank when the target is not affirmatively recommended.

- **Positions count distinct brands, not products.** Map every recommended product or SKU to its brand (for the target, any alias in the frozen alias table) and count each brand once, at its first affirmative appearance. An answer recommending A-X1, A-X2, A-X3, then B-Y1 puts brand A at position 1 and brand B at position 2.
- An answer grouped by category ("best overall", "best budget") is flattened in reading order: the first group's pick is position 1, the next group's new pick is position 2, and so on.
- A table is read row by row, top to bottom.
- A brand mentioned only as a warning, an exclusion, or a non-recommended counterexample is not counted and gets no position.

### Splitting and classifying claims

Applies to every factual statement the answer makes about the target.

1. **One claim is one subject, one attribute, one value.** "The X1 costs $279 and is UL listed" is two claims. "Available in 110-120V and 220-240V editions" is two claims.
2. **Checkable** (`checkable_claims`): the attribute appears in the frozen evidence sheet for that market. Each checkable claim is either verified (`verified_claims`) or carries one reason code.
3. **Unverifiable** (`unverifiable_claims`): a factual claim about an attribute the evidence sheet does not cover. It is counted in its own column and is **excluded from both ratios**. A high count is a signal to extend the evidence sheet, or of fabrication; it is never silently treated as wrong or as right.
4. **Not a claim**: opinions and hedged language without a checkable value ("popular", "generally well reviewed").
5. **Cited** (`cited_claims`): a checkable claim counts as cited when a source attached to the answer states it, and that source is either an official domain from the alias table or a third-party page that makes the same statement explicitly. On surfaces that attach sources per claim, use the source attached to that claim. On surfaces that only show an answer-level source list, any listed source that states the claim counts.

## 4. Aggregation

- **Per prompt**: average each metric over its valid repeats (rows that are not `TRANSPORT_ERROR`, `REFUSAL`, or `NOT_APPLICABLE`).
- **Per engine, language, and pool**: sum numerators and denominators over runs (`k / n`), and state how many distinct prompts contributed. Do not pool across engines or languages without saying so.
- **Uncertainty**: with 3 repeats a single prompt can only show `0/3`, `1/3`, `2/3`, or `3/3`. Report pooled rates with a 95% Wilson interval, and treat differences inside the interval as noise.
- **Ratios**: report Description Accuracy and Source Coverage as the ratio of pooled sums, with the pooled `unverifiable_claims` count alongside.
- **`NA` is per metric.** A run whose Source Coverage is `NA` (for example, the surface showed no sources) contributes nothing to the Source Coverage sums, while its `verified_claims` and `checkable_claims` still count toward Description Accuracy. A sourced 3/3 repeat plus a source-less repeat with three claims pools to Source Coverage 3/3, not 3/6. Report `NA` for a metric when no eligible run remains.

## 5. Scoring Sheet Columns

The complete column set of [`scoring-sheet.csv`](./scoring-sheet.csv), in order. A test keeps this table and the CSV header identical.

| Column | Filled by | Meaning |
| --- | --- | --- |
| `prompt_id` | dataset | Prompt identifier: `<profile_id>@<hash>:[<scenario>:]<template_id>:<lang>` for generated sets, or the id from `data/prompts.json` |
| `industry` | dataset | Industry of the prompt |
| `intent` | dataset | `discovery`, `shortlist`, `comparison`, or `verification` |
| `market` | dataset | ISO 3166-1 alpha-2 market code |
| `lang` | dataset | `en` or `zh-CN` |
| `pool` | dataset | `unbranded` or `branded`; never pooled together |
| `engine` | rater | AI engine or product name |
| `surface` | rater | `web`, `app`, or `api` |
| `model_version` | rater | Model version, if disclosed |
| `locale` | rater | Account or interface locale used for the run |
| `search_mode` | rater | `web-search-on` or `offline` |
| `run_date` | rater | Date of the run |
| `repeat_1_to_3` | rater | Repeat index; duplicate the row for repeats 2 and 3 |
| `mention_0_1` | rater | Mention |
| `mention_sentiment` | rater | `positive`, `neutral`, or `negative` |
| `first_position` | rater | Rank among distinct recommended brands; blank if not recommended |
| `top3_0_1` | rater | Top-3 |
| `first_pick_0_1` | rater | First-Pick |
| `verified_claims` | rater | Checkable claims that match the evidence sheet |
| `checkable_claims` | rater | Claims whose attribute is in the evidence sheet |
| `cited_claims` | rater | Checkable claims stated by an attached source |
| `unverifiable_claims` | rater | Claims about attributes the evidence sheet does not cover |
| `accuracy_reason_codes` | rater | One code per checkable claim that is not verified: `WRONG_SPEC`, `OUTDATED_PRICE`, `BRAND_CONFUSION` |
| `cited_urls` | rater | Every citation URL attached to the answer |
| `status_or_error` | rater | Blank for a valid run, else `TRANSPORT_ERROR`, `REFUSAL`, or `NOT_APPLICABLE` |

## 6. Inter-Rater Calibration

Before scoring a full multi-platform batch:
1. Have two raters independently score a frozen 10-answer calibration set.
2. Adjudicate disagreements on claim splitting, claim classification, and recommendation counting.
3. Lock the adjudicated notes before scoring the remaining runs.
