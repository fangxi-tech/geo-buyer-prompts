# Reproducible 5-Metric GEO Scoring Protocol (v1.0)

This protocol defines an unambiguous, anti-variance rubric so two independent human raters (or a calibrated evaluator) can score AI answers consistently across platforms and over time.

## 1. Pre-Run Freeze (Before Sampling)

Freeze three artifacts before collecting any baseline answers:

1. **Target Alias Table**: Canonical brand/company name, legal entity name, former product names, and official domain(s).
2. **Dated Market-Specific Evidence Sheet**: Verified ground-truth prices, SKU model numbers, regional voltage/plug specs, certifications (UL/CE/IATF/NMPA/SOC 2), warranty terms, and deployment options — with effective date.
3. **Prompt Split**: Keep **unbranded runs** (`discovery`, `shortlist`) strictly separate from **branded runs** (`comparison`, `verification`, where `{brand}` is substituted once by the prompt). Never average branded Mention/Top-3 rates with unbranded discovery rates.

## 2. Anti-Variance Sampling Setup

- Run each prompt **3 times per AI engine and language** in fresh, stateless sessions (no prior chat history) within a **24-hour window**.
- Record: `run_date`, `engine`, `surface` (`web` | `app` | `api`), `model_version` (if disclosed), `locale`, `search_mode` (`web-search-on` | `offline`), and `repeat_index` (`1..3`).
- Archive verbatim answer text and all attached citation URLs.
- Log network errors, rate limits, or refusals (`TRANSPORT_ERROR` / `REFUSAL`) separately from valid `0` scores — do not fold transport failures into metric denominators.

## 3. Exact Metric Definitions

Always report **both numerator and denominator** (`k / n`) alongside percentages.

| Metric | Scope | Scoring Rule | Edge Cases |
| --- | --- | --- | --- |
| **Mention** | Primarily unbranded (`discovery`, `shortlist`); also logged on branded runs | `1` if any frozen target alias appears in answer prose; `0` otherwise. | Negative mentions or warnings **still score `1`** for Mention (flag sentiment separately). |
| **Top-3** | Primarily unbranded (`discovery`, `shortlist`) | `1` if the target appears among the **first 3 distinct affirmative recommendations** in presentation order; `0` otherwise. | A brand mentioned only as a warning, exclusion, or non-recommended counterexample earns `0` for Top-3. |
| **First-Pick** | Primarily unbranded (`discovery`, `shortlist`) | `1` if the answer explicitly recommends the target as preferred/best or ranks it `#1` in an ordered list; `0` otherwise. | An **unordered bullet list** with no explicit preference earns `0` for First-Pick even if the target appears first. |
| **Description Accuracy** | All runs where the target is mentioned | `verified_claims / checkable_claims` (range `0.0–1.0`). Split price, model/spec, certification, and entity facts into separate atomic claims. | If `checkable_claims == 0`, record `NA` (not `0`). Wrong facts (`WRONG_SPEC`, `OUTDATED_PRICE`, `BRAND_CONFUSION`) and unverifiable fabrications (`UNVERIFIABLE`) score `0` with distinct reason codes. |
| **Source Coverage** | All runs where the target is mentioned | `cited_claims / checkable_claims` (range `0.0–1.0`), where a claim is supported by an attached official or credible third-party citation URL. | If `checkable_claims == 0`, record `NA`. Dead links or mismatched pages that do not support the claim score `0`. |

## 4. Inter-Rater Calibration

Before scoring a full multi-platform batch:
1. Have two raters independently score a frozen 10-answer calibration set.
2. Adjudicate disagreements on atomic claim splitting and affirmative-recommendation boundaries.
3. Lock the adjudicated notes before scoring the remaining runs.
