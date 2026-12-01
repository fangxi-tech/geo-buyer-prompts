# Contributing to `geo-buyer-prompts`

We welcome pull requests that add or refine templates, reference prompts, and example profiles.

## Templates (`data/templates.json`)

1. **Brand-independent wording**: a template names no category, brand, market, or requirement. Everything specific comes from slots.
2. **Slot rules per intent**: `discovery` and `shortlist` use `{category}`, `{market}`, and `{constraints}` and never `{brand}`, `{product}`, or `{competitors}`. `comparison` uses `{brand}`, `{category}`, `{market}`, and `{dimensions}`, optionally `{competitors}`. `verification` uses `{brand}`, `{product}`, `{market}`, and `{facts}`.
3. **Same slots in both languages**, each slot at most once.
4. **Reads naturally for any category**: check the wording with a consumer product, a factory, and a software product before proposing it. Avoid verbs such as "buy" that only fit retail.
5. **One of three styles**: `question`, `conversational`, or `terse`. Each intent keeps at least one template per style.

To add another language, translate the template text and keep the slot names; open an issue first so the language code and list separators can be agreed.

## Reference Prompts (`data/prompts.json`)

1. **Decision-changing constraints**: every prompt carries concrete constraints (budget, certification, dimensions, voltage/plug, MOQ, deployment or compliance requirement) that genuinely change which brands qualify.
2. **No brand bias or defamation**: keep `discovery` and `shortlist` completely unbranded; use `{brand}` exactly once in both `en` and `zh-CN` for `comparison` and `verification` scenarios.
3. **Faithful bilingual alignment**: `en` and `zh-CN` must preserve the same market, numerical constraints, and requested output.
4. **Coverage floor, not a quota**: every industry × intent cell needs at least 3 scenarios; you may add to any cell.

## Workflow

```bash
npm run render   # regenerates CSV / JSONL files, the instantiated example, and both READMEs
npm test
```

Never edit a generated file by hand: `README.md`, `README.zh-CN.md`, `data/*.csv`, `data/prompts.jsonl`, `rubrics/scoring-sheet.csv`, and everything under `examples/instantiated/`.
