// Fill the brand-independent templates in data/templates.json with one brand profile, producing
// a prompt set and a ready-to-fill scoring sheet in which every prompt applies to that brand.
//
//   node scripts/instantiate.mjs <profile.json> [--out <dir>] [--langs en,zh-CN] [--repeats 3]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LANGUAGES, csvCell, poolOf, scoringRow, scoringSheetCsv } from './sheet.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export const INDUSTRY_IDS = ['global-export', 'consumer', 'beauty', 'manufacturing', 'b2b-saas'];
export const INTENT_IDS = ['discovery', 'shortlist', 'comparison', 'verification'];
export const STYLE_IDS = ['question', 'conversational', 'terse'];

/** Every slot a template may use. `list` slots take 1-5 short phrases and are joined per language. */
export const SLOTS = {
  category: { kind: 'text', description: 'Plural noun phrase for what the buyer is choosing, e.g. "robot vacuums"' },
  market: { kind: 'text', description: 'Where the buyer is shopping, as it reads after "in", e.g. "the US"' },
  constraints: { kind: 'list', description: 'Decision-changing requirements: budget, certification, size, voltage, MOQ, deployment' },
  brand: { kind: 'text', description: 'The target brand or company name exactly as buyers write it' },
  product: { kind: 'text', description: 'One specific product, model, or plan of the target brand' },
  competitors: { kind: 'list', description: 'Named alternatives the buyer would realistically compare against' },
  dimensions: { kind: 'list', description: 'What the comparison should focus on' },
  facts: { kind: 'list', description: 'Checkable facts to verify, each covered by your evidence sheet' },
};

/** Slots each intent must use, and the ones it must never use. Unbranded prompts cannot name the target. */
export const INTENT_SLOT_RULES = {
  discovery: { required: ['category', 'market', 'constraints'], forbidden: ['brand', 'product', 'competitors', 'dimensions', 'facts'] },
  shortlist: { required: ['category', 'market', 'constraints'], forbidden: ['brand', 'product', 'competitors', 'dimensions', 'facts'] },
  comparison: { required: ['brand', 'category', 'market', 'dimensions'], forbidden: ['product', 'constraints', 'facts'] },
  verification: { required: ['brand', 'product', 'market', 'facts'], forbidden: ['category', 'constraints', 'competitors', 'dimensions'] },
};

const LIST_SEPARATOR = { en: '; ', 'zh-CN': '；' };

/** "A", "A and B", "A, B, and C" in English; "A、B、C" in Chinese. */
function joinNames(names, lang) {
  if (lang !== 'en') return names.join('、');
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
}

const CJK = '\\u3000-\\u303f\\u4e00-\\u9fff\\uff00-\\uffef';
const SPACE_BETWEEN_CJK_RE = new RegExp(`(?<=[${CJK}]) +(?=[${CJK}])`, 'g');

const HAN = '\\u4e00-\\u9fff';
const HAN_THEN_LATIN_RE = new RegExp(`([${HAN}])([A-Za-z0-9])`, 'g');
const LATIN_THEN_HAN_RE = new RegExp(`([A-Za-z0-9])([${HAN}])`, 'g');

/**
 * Spacing for filled Chinese text, which depends on what the slot values turn out to be:
 * - a space left between two CJK characters (a template's "{brand} 和" around a Chinese brand)
 *   is removed;
 * - a Chinese character directly touching a Latin letter or digit ("国内的PCBA") gets the
 *   single space the rest of the dataset uses ("国内的 PCBA").
 */
function tidy(text, lang) {
  if (lang !== 'zh-CN') return text;
  return text
    .replace(SPACE_BETWEEN_CJK_RE, '')
    .replace(HAN_THEN_LATIN_RE, '$1 $2')
    .replace(LATIN_THEN_HAN_RE, '$1 $2');
}
const PLACEHOLDER_RE = /\{([a-z_]+)\}/g;
const PROFILE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_LIST_ITEMS = 5;

export function slotsOf(text) {
  return [...new Set([...String(text ?? '').matchAll(PLACEHOLDER_RE)].map(m => m[1]))];
}

/** Structural checks for data/templates.json. */
export function validateTemplates(templates, { minPerIntent = 3 } = {}) {
  const errors = [];
  if (!Array.isArray(templates) || templates.length === 0) return ['data/templates.json must be a non-empty array'];
  const seen = new Set();
  const perIntent = new Map();
  const stylesPerIntent = new Map();

  templates.forEach((t, idx) => {
    const label = `templates[${idx}] (${t?.id || 'unknown'})`;
    if (!t || typeof t !== 'object' || Array.isArray(t)) {
      errors.push(`${label}: entry must be an object`);
      return;
    }
    if (Object.keys(t).sort().join(',') !== 'id,intent,style,text') {
      errors.push(`${label}: keys must be exactly [id, intent, style, text]`);
      return;
    }
    if (typeof t.id !== 'string' || !PROFILE_ID_RE.test(t.id)) errors.push(`${label}: id must be a lowercase slug`);
    else if (seen.has(t.id)) errors.push(`${label}: duplicate id "${t.id}"`);
    else seen.add(t.id);

    if (!INTENT_IDS.includes(t.intent)) {
      errors.push(`${label}: invalid intent "${t.intent}"`);
      return;
    }
    if (!STYLE_IDS.includes(t.style)) errors.push(`${label}: invalid style "${t.style}"`);
    perIntent.set(t.intent, (perIntent.get(t.intent) || 0) + 1);
    if (!stylesPerIntent.has(t.intent)) stylesPerIntent.set(t.intent, new Set());
    stylesPerIntent.get(t.intent).add(t.style);

    if (!t.text || Object.keys(t.text).sort().join(',') !== [...LANGUAGES].sort().join(',')) {
      errors.push(`${label}: text must have exactly the languages [${LANGUAGES.join(', ')}]`);
      return;
    }
    const rules = INTENT_SLOT_RULES[t.intent];
    const slotSets = LANGUAGES.map(lang => slotsOf(t.text[lang]).sort());
    for (const [i, lang] of LANGUAGES.entries()) {
      const text = t.text[lang];
      if (typeof text !== 'string' || text.trim().length < 8) {
        errors.push(`${label} (${lang}): text is too short`);
        continue;
      }
      const used = slotSets[i];
      const unknown = used.filter(s => !(s in SLOTS));
      if (unknown.length) errors.push(`${label} (${lang}): unknown slot(s) {${unknown.join('}, {')}}`);
      const missing = rules.required.filter(s => !used.includes(s));
      if (missing.length) errors.push(`${label} (${lang}): intent "${t.intent}" requires slot(s) {${missing.join('}, {')}}`);
      const forbidden = used.filter(s => rules.forbidden.includes(s));
      if (forbidden.length) errors.push(`${label} (${lang}): intent "${t.intent}" must not use slot(s) {${forbidden.join('}, {')}}`);
      // Each slot once: a repeated {brand} would inflate mention-style metrics.
      for (const s of used) {
        if (text.split(`{${s}}`).length - 1 > 1) errors.push(`${label} (${lang}): slot {${s}} appears more than once`);
      }
    }
    if (slotSets[0].join(',') !== slotSets[1].join(',')) {
      errors.push(`${label}: en and zh-CN must use the same slots (${slotSets[0].join(', ')} vs ${slotSets[1].join(', ')})`);
    }
  });

  for (const intent of INTENT_IDS) {
    const count = perIntent.get(intent) || 0;
    if (count < minPerIntent) errors.push(`coverage check failed: intent "${intent}" has ${count} template(s) (minimum ${minPerIntent})`);
    const missingStyles = STYLE_IDS.filter(s => !(stylesPerIntent.get(intent) || new Set()).has(s));
    if (count >= minPerIntent && missingStyles.length) errors.push(`coverage check failed: intent "${intent}" has no "${missingStyles.join('", "')}" template`);
  }
  return errors;
}

function slotValue(profile, slot, lang) {
  return profile?.[slot]?.[lang];
}

/** Check that a profile can fill every slot the chosen templates need, in every requested language. */
export function validateProfile(profile, { languages = LANGUAGES, templates = [] } = {}) {
  const errors = [];
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return ['profile must be a JSON object'];
  if (typeof profile.profile_id !== 'string' || !PROFILE_ID_RE.test(profile.profile_id)) {
    errors.push('profile_id must be a lowercase slug such as "acme-robot-vacuums-uk"');
  }
  if (!INDUSTRY_IDS.includes(profile.industry)) errors.push(`industry must be one of ${INDUSTRY_IDS.join(', ')}`);
  if (typeof profile.market?.code !== 'string' || !/^[A-Z]{2}$/.test(profile.market.code)) {
    errors.push('market.code must be an ISO 3166-1 alpha-2 code such as "US"');
  }
  const unknownLangs = languages.filter(l => !LANGUAGES.includes(l));
  if (unknownLangs.length) errors.push(`unsupported language(s): ${unknownLangs.join(', ')} (templates exist for ${LANGUAGES.join(', ')})`);
  if (languages.length === 0) errors.push('at least one language is required');

  const neededSlots = templates.length
    ? [...new Set(templates.flatMap(t => slotsOf(t.text.en)))]
    : Object.keys(SLOTS);
  for (const lang of languages.filter(l => LANGUAGES.includes(l))) {
    for (const slot of neededSlots) {
      const value = slotValue(profile, slot, lang);
      if (SLOTS[slot].kind === 'list') {
        if (!Array.isArray(value) || value.length === 0) {
          errors.push(`${slot}.${lang} must be a non-empty array of short phrases`);
        } else {
          if (value.length > MAX_LIST_ITEMS) errors.push(`${slot}.${lang} has ${value.length} items; keep it to ${MAX_LIST_ITEMS} or fewer so the prompt stays realistic`);
          if (value.some(v => typeof v !== 'string' || !v.trim())) errors.push(`${slot}.${lang} contains an empty item`);
        }
      } else if (typeof value !== 'string' || !value.trim()) {
        errors.push(`${slot}.${lang} must be a non-empty string`);
      }
    }
  }
  // Both language versions of a list should describe the same items.
  for (const slot of neededSlots.filter(s => SLOTS[s].kind === 'list')) {
    const lengths = languages.map(l => slotValue(profile, slot, l)).filter(Array.isArray).map(v => v.length);
    if (new Set(lengths).size > 1) errors.push(`${slot} has a different number of items per language (${lengths.join(' vs ')})`);
  }
  return errors;
}

function fill(template, profile, lang) {
  const filled = template.text[lang].replace(PLACEHOLDER_RE, (match, slot) => {
    const value = slotValue(profile, slot, lang);
    if (Array.isArray(value)) {
      const items = value.map(v => v.trim());
      return slot === 'competitors' ? joinNames(items, lang) : items.join(LIST_SEPARATOR[lang]);
    }
    return typeof value === 'string' ? value.trim() : match;
  });
  return tidy(filled, lang);
}

/**
 * Instantiate every template for one profile. Returns { prompts, errors }; `prompts` is empty
 * whenever `errors` is not, so a half-valid set can never be scored by accident.
 */
export function instantiate(profile, templates, { languages = LANGUAGES } = {}) {
  const errors = [...validateTemplates(templates), ...validateProfile(profile, { languages, templates })];
  if (errors.length) return { prompts: [], errors };

  const prompts = [];
  const sorted = [...templates].sort((a, b) => INTENT_IDS.indexOf(a.intent) - INTENT_IDS.indexOf(b.intent) || a.id.localeCompare(b.id));
  for (const template of sorted) {
    for (const lang of languages) {
      const prompt = fill(template, profile, lang);
      const id = `${profile.profile_id}:${template.id}:${lang}`;
      if (PLACEHOLDER_RE.test(prompt)) errors.push(`${id}: unfilled placeholder remains in "${prompt}"`);
      PLACEHOLDER_RE.lastIndex = 0;
      if (poolOf(template.intent) === 'unbranded') {
        // An unbranded prompt that names the target would turn Mention into a tautology.
        for (const slot of ['brand', 'product']) {
          const name = slotValue(profile, slot, lang);
          if (typeof name === 'string' && name.trim() && prompt.toLowerCase().includes(name.trim().toLowerCase())) {
            errors.push(`${id}: unbranded prompt contains the target ${slot} "${name.trim()}"; remove it from category or constraints`);
          }
        }
      }
      prompts.push({
        id,
        profile_id: profile.profile_id,
        template_id: template.id,
        industry: profile.industry,
        intent: template.intent,
        style: template.style,
        market: profile.market.code,
        lang,
        branded: poolOf(template.intent) === 'branded',
        prompt,
      });
    }
  }
  return errors.length ? { prompts: [], errors } : { prompts, errors: [] };
}

export function renderInstantiatedCsv(prompts) {
  const header = ['id', 'profile_id', 'template_id', 'industry', 'intent', 'style', 'market', 'lang', 'pool', 'prompt'];
  const rows = prompts.map(p => [p.id, p.profile_id, p.template_id, p.industry, p.intent, p.style, p.market, p.lang, poolOf(p.intent), p.prompt].map(csvCell).join(','));
  return `${[header.join(','), ...rows].join('\n')}\n`;
}

export function renderInstantiatedJsonl(prompts) {
  return `${prompts.map(p => JSON.stringify(p)).join('\n')}\n`;
}

/** Scoring sheet with one row per prompt and repeat, so it can be filled in as-is. */
export function renderInstantiatedSheet(prompts, { repeats = 3 } = {}) {
  const rows = [];
  for (const p of prompts) {
    for (let repeat = 1; repeat <= repeats; repeat++) {
      rows.push(scoringRow({ promptId: p.id, industry: p.industry, intent: p.intent, market: p.market, lang: p.lang, repeat }));
    }
  }
  return scoringSheetCsv(rows);
}

export function renderInstantiated(profile, templates, options = {}) {
  const { prompts, errors } = instantiate(profile, templates, options);
  if (errors.length) return { errors };
  return {
    errors: [],
    prompts,
    files: {
      'prompts.csv': renderInstantiatedCsv(prompts),
      'prompts.jsonl': renderInstantiatedJsonl(prompts),
      'scoring-sheet.csv': renderInstantiatedSheet(prompts, options),
    },
  };
}

function parseCliArgs(argv) {
  const opts = { profilePath: null, out: null, languages: LANGUAGES, repeats: 3 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out') opts.out = argv[++i];
    else if (arg === '--langs') opts.languages = String(argv[++i] || '').split(',').map(s => s.trim()).filter(Boolean);
    else if (arg === '--repeats') opts.repeats = Number(argv[++i]);
    else if (arg.startsWith('-')) throw new Error(`Unknown option: ${arg}`);
    else if (opts.profilePath) throw new Error(`Unexpected extra argument: ${arg}`);
    else opts.profilePath = arg;
  }
  if (!opts.profilePath) throw new Error('Usage: node scripts/instantiate.mjs <profile.json> [--out <dir>] [--langs en,zh-CN] [--repeats 3]');
  if (!Number.isInteger(opts.repeats) || opts.repeats < 1 || opts.repeats > 10) throw new Error('--repeats must be an integer between 1 and 10');
  return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const opts = parseCliArgs(process.argv.slice(2));
    const profile = JSON.parse(await readFile(resolve(opts.profilePath), 'utf8'));
    const templates = JSON.parse(await readFile(join(ROOT, 'data', 'templates.json'), 'utf8'));
    const result = renderInstantiated(profile, templates, { languages: opts.languages, repeats: opts.repeats });
    if (result.errors.length) {
      console.error('Profile cannot be instantiated:\n- ' + result.errors.join('\n- '));
      process.exit(1);
    }
    const outDir = resolve(opts.out || join('out', profile.profile_id));
    await mkdir(outDir, { recursive: true });
    for (const [name, content] of Object.entries(result.files)) {
      await writeFile(join(outDir, name), content, 'utf8');
    }
    const unbranded = result.prompts.filter(p => !p.branded).length;
    console.log(`Wrote ${result.prompts.length} prompts (${unbranded} unbranded, ${result.prompts.length - unbranded} branded) and a ${result.prompts.length * opts.repeats}-row scoring sheet to ${outDir}`);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}
