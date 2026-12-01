// Shared CSV helpers and the scoring-sheet column set, used by both the reference-prompt
// renderer and the template instantiator so the two sheets can never disagree.

export const LANGUAGES = ['en', 'zh-CN'];
export const BRANDED_INTENTS = new Set(['comparison', 'verification']);

/** Dataset metadata columns, then the columns a rater fills in. Mirrors rubrics/scoring-protocol.md. */
export const SCORING_SHEET_HEADER = [
  'prompt_id', 'industry', 'intent', 'market', 'lang', 'pool',
  'engine', 'surface', 'model_version', 'locale', 'search_mode', 'run_date', 'repeat_1_to_3',
  'mention_0_1', 'mention_sentiment', 'first_position', 'top3_0_1', 'first_pick_0_1',
  'verified_claims', 'checkable_claims', 'cited_claims', 'unverifiable_claims',
  'accuracy_reason_codes', 'cited_urls', 'status_or_error',
];

export function csvCell(v) {
  const s = String(v ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

export function poolOf(intent) {
  return BRANDED_INTENTS.has(intent) ? 'branded' : 'unbranded';
}

/** One empty scoring row: metadata filled in, every rater column blank. */
export function scoringRow({ promptId, industry, intent, market, lang, repeat = 1 }) {
  const meta = { prompt_id: promptId, industry, intent, market, lang, pool: poolOf(intent), repeat_1_to_3: String(repeat) };
  return SCORING_SHEET_HEADER.map(column => csvCell(meta[column] ?? '')).join(',');
}

export function scoringSheetCsv(rows) {
  return `${[SCORING_SHEET_HEADER.map(csvCell).join(','), ...rows].join('\n')}\n`;
}
