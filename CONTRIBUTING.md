# Contributing to `geo-buyer-prompts`

We welcome pull requests expanding or refining realistic, brand-neutral buyer prompts across industries and markets.

## Prompt Quality Rules

1. **Decision-changing constraints**: Every prompt must carry concrete constraints (budget, certification, dimensions, voltage/plug, MOQ, deployment/compliance requirement) that genuinely change which brands qualify.
2. **No brand bias or defamation**: Keep `discovery` and `shortlist` completely unbranded; use `{brand}` exactly once in both `en` and `zh-CN` for `comparison` and `verification` scenarios.
3. **Faithful bilingual alignment**: `en` and `zh-CN` must preserve the same market, numerical constraints, and requested output.

## Workflow

```bash
npm run render
npm test
```
