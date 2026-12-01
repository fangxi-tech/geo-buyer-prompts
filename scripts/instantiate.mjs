// Fill the brand-independent templates in data/templates.json with one brand profile, producing
// a prompt set and a ready-to-fill scoring sheet in which every prompt applies to that brand.
//
//   node scripts/instantiate.mjs <profile.json> [--out <dir>] [--langs en,zh-CN] [--repeats 3]
//                                               [--allow-brand-text]
import { createHash } from 'node:crypto';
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
  category: { kind: 'text', description: 'Plural noun phrase for what the buyer is choosing, e.g. "robot vacuums". Include the supplier origin when it matters ("Chinese PCBA contract manufacturers")' },
  market: { kind: 'text', description: 'The market the buyer is in, as it reads after "in", e.g. "the US". Not where the supplier is located' },
  constraints: { kind: 'list', description: 'Decision-changing requirements taken from buyer research: budget, certification, size, voltage, MOQ, deployment' },
  brand: { kind: 'text', description: 'The target brand or company name exactly as buyers write it' },
  product: { kind: 'text', description: 'One specific product, model, plan, or core service line of the target brand' },
  competitors: { kind: 'list', description: 'Named alternatives the buyer would realistically compare against (never the target itself)' },
  dimensions: { kind: 'list', description: 'What the comparison should focus on' },
  facts: { kind: 'list', description: 'Neutral things to check ("current official price"), each covered by your evidence sheet' },
};

/** Slots each intent must use, and the ones it must never use. Unbranded prompts cannot name the target. */
export const INTENT_SLOT_RULES = {
  discovery: { required: ['category', 'market', 'constraints'], forbidden: ['brand', 'product', 'competitors', 'dimensions', 'facts'] },
  shortlist: { required: ['category', 'market', 'constraints'], forbidden: ['brand', 'product', 'competitors', 'dimensions', 'facts'] },
  comparison: { required: ['brand', 'category', 'market', 'dimensions'], forbidden: ['product', 'constraints', 'facts'] },
  verification: { required: ['brand', 'product', 'market', 'facts'], forbidden: ['category', 'constraints', 'competitors', 'dimensions'] },
};

const LIST_SEPARATOR = { en: '; ', 'zh-CN': '；' };
const SLOT_TOKEN_RE = /\{([a-z_]+)\}/g;
const SLOT_SPLIT_RE = /(\{[a-z_]+\})/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_LIST_ITEMS = 5;
const MAX_SCENARIOS = 6;
const DEFAULT_SCENARIO_ID = 'default';

/** "A", "A and B", "A, B, and C" in English; "A、B、C" in Chinese. */
function joinNames(names, lang) {
  if (lang !== 'en') return names.join('、');
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
}

const isHan = ch => /[一-鿿]/.test(ch);
// Includes the curly quotes, dash, ellipsis, and middle dot that Chinese text takes from General Punctuation.
const isCjkPunctuation = ch => /[\u3000-\u303f\uff00-\uffef“”‘’—…·]/.test(ch);
const isWordChar = ch => /[\p{L}\p{N}]/u.test(ch);

/**
 * Decide the spacing where template text and a slot value meet in Chinese output. Only the
 * junction is adjusted, so a supplied value (a brand such as "360安全卫士") is never rewritten:
 * - next to CJK punctuation, or between two Chinese characters: no space;
 * - Chinese meeting anything else (Latin letters of any alphabet, digits, symbols): one space;
 * - two non-Chinese pieces: one space if the template had one, or if both edges are letters
 *   or digits and would otherwise run together ("{market}{category}" -> "US CRM").
 */
function joinZhAt(left, right, hadSpace) {
  const a = left.at(-1);
  const b = right[0];
  if (isCjkPunctuation(a) || isCjkPunctuation(b)) return left + right;
  if (isHan(a) && isHan(b)) return left + right;
  if (isHan(a) || isHan(b)) return `${left} ${right}`;
  return `${left}${hadSpace || (isWordChar(a) && isWordChar(b)) ? ' ' : ''}${right}`;
}

function slotText(values, slot, lang) {
  const value = values[slot];
  if (Array.isArray(value)) {
    const items = value.map(v => v.trim());
    return slot === 'competitors' ? joinNames(items, lang) : items.join(LIST_SEPARATOR[lang]);
  }
  return typeof value === 'string' ? value.trim() : `{${slot}}`;
}

function fill(text, values, lang) {
  if (lang !== 'zh-CN') return text.replace(SLOT_TOKEN_RE, (match, slot) => slotText(values, slot, lang));
  // Alternating literal segments and slot values. A whitespace-only literal between two slots
  // ("{brand} {product}") is remembered as a pending space instead of being dropped.
  let out = '';
  let pendingSpace = false;
  for (const segment of text.split(SLOT_SPLIT_RE)) {
    const slot = /^\{([a-z_]+)\}$/.exec(segment)?.[1];
    const piece = slot ? slotText(values, slot, lang) : segment;
    const core = piece.replace(/^ +| +$/g, '');
    if (core === '') {
      if (piece !== '') pendingSpace = true;
      continue;
    }
    const hadSpace = pendingSpace || piece.startsWith(' ');
    out = out === '' ? core : joinZhAt(out, core, hadSpace);
    pendingSpace = piece.endsWith(' ');
  }
  return out;
}

/**
 * True when `name` occurs in `text` as a name rather than as a fragment of a longer Latin word.
 * - Names of four or more characters match case-insensitively, and a hyphen does not hide
 *   them: "hubspot-compatible" and "non-HubSpot" both name HubSpot.
 * - Names shorter than that are easily ordinary words, so they must match exactly and stand
 *   alone: "On" does not match "on", "online", or "On-premise".
 * - A name that starts with a digit does not match inside an amount: "3M" is not "$3M".
 * Chinese has no word boundaries, so a Chinese name matches as a plain substring.
 */
export function containsName(text, name) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const short = trimmed.length < 4;
  const inside = `A-Za-z0-9${short ? '-' : ''}`;
  const before = /^[A-Za-z0-9]/.test(trimmed) ? `(?<![${inside}${/^[0-9]/.test(trimmed) ? '$€£¥' : ''}])` : '';
  const after = /[A-Za-z0-9]$/.test(trimmed) ? `(?![${inside}])` : '';
  return new RegExp(`${before}${escaped}${after}`, short ? '' : 'i').test(String(text ?? ''));
}

export function slotsOf(text) {
  return [...new Set([...String(text ?? '').matchAll(SLOT_TOKEN_RE)].map(m => m[1]))];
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
    if (typeof t.id !== 'string' || !SLUG_RE.test(t.id)) errors.push(`${label}: id must be a lowercase slug`);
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

    if (!t.text || typeof t.text !== 'object' || Object.keys(t.text).sort().join(',') !== [...LANGUAGES].sort().join(',')) {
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
      // Anything brace-like that is not a well-formed {slot} ("{Brand}", "{market-code}", "{brand ")
      // would otherwise be copied into the output verbatim.
      if (/[{}]/.test(text.replace(SLOT_TOKEN_RE, ''))) {
        errors.push(`${label} (${lang}): malformed placeholder; slots must look like {lowercase_name}`);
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

/**
 * Requirement sets for the unbranded prompts. A profile gives either one `constraints` list or
 * several named `scenarios`; more scenarios mean more distinct unbranded questions, so a single
 * lucky or unlucky requirement set does not decide the whole Mention / Top-3 result.
 */
export function scenariosOf(profile) {
  if (Array.isArray(profile?.scenarios)) return profile.scenarios;
  return [{ id: DEFAULT_SCENARIO_ID, constraints: profile?.constraints }];
}

function checkList(errors, label, value) {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`${label} must be a non-empty array of short phrases`);
    return;
  }
  if (value.length > MAX_LIST_ITEMS) errors.push(`${label} has ${value.length} items; keep it to ${MAX_LIST_ITEMS} or fewer so the prompt stays realistic`);
  if (value.some(v => typeof v !== 'string' || !v.trim())) errors.push(`${label} contains an empty item`);
}

function checkSameLength(errors, label, perLanguage, languages) {
  const lengths = languages.map(l => perLanguage?.[l]).filter(Array.isArray).map(v => v.length);
  if (new Set(lengths).size > 1) errors.push(`${label} has a different number of items per language (${lengths.join(' vs ')})`);
}

function spellings(perLanguage) {
  if (!perLanguage || typeof perLanguage !== 'object') return [];
  return [...new Set(Object.values(perLanguage).filter(v => typeof v === 'string' && v.trim()).map(v => v.trim()))];
}

/** Every spelling of the target brand across the profile's languages. */
function brandNames(profile) {
  return spellings(profile?.brand);
}

/**
 * Product names distinctive enough to identify the target on their own: more than one word, or
 * containing a digit ("Bambino Plus", "iPhone 16", "Model X1"). A single generic word such as
 * "Enterprise", "Pro", or "专业版" appears in ordinary requirements and is not treated as a leak.
 */
function distinctiveProductNames(profile) {
  return spellings(profile?.product).filter(name => /\s/.test(name) || /\d/.test(name));
}

/** Check that a profile can fill every slot the templates need, in every requested language. */
export function validateProfile(profile, { languages = LANGUAGES, templates = [], allowBrandText = false } = {}) {
  const errors = [];
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return ['profile must be a JSON object'];
  if (typeof profile.profile_id !== 'string' || !SLUG_RE.test(profile.profile_id)) {
    errors.push('profile_id must be a lowercase slug such as "acme-robot-vacuums-uk"');
  }
  if (!INDUSTRY_IDS.includes(profile.industry)) errors.push(`industry must be one of ${INDUSTRY_IDS.join(', ')}`);
  if (typeof profile.market?.code !== 'string' || !/^[A-Z]{2}$/.test(profile.market.code)) {
    errors.push('market.code must be an ISO 3166-1 alpha-2 code such as "US"');
  }
  const unknownLangs = languages.filter(l => !LANGUAGES.includes(l));
  if (unknownLangs.length) errors.push(`unsupported language(s): ${unknownLangs.join(', ')} (templates exist for ${LANGUAGES.join(', ')})`);
  if (languages.length === 0) errors.push('at least one language is required');
  const langs = languages.filter(l => LANGUAGES.includes(l));

  // Only well-formed templates and known slots are consulted, so a broken template set yields
  // validation errors from validateTemplates instead of an exception here.
  const fromTemplates = Array.isArray(templates) ? templates.flatMap(t => slotsOf(t?.text?.en)).filter(s => s in SLOTS) : [];
  const neededSlots = fromTemplates.length ? [...new Set(fromTemplates)] : Object.keys(SLOTS);

  for (const slot of neededSlots.filter(s => s !== 'constraints')) {
    for (const lang of langs) {
      const value = profile?.[slot]?.[lang];
      if (SLOTS[slot].kind === 'list') checkList(errors, `${slot}.${lang}`, value);
      else if (typeof value !== 'string' || !value.trim()) errors.push(`${slot}.${lang} must be a non-empty string`);
    }
    if (SLOTS[slot].kind === 'list') checkSameLength(errors, slot, profile?.[slot], langs);
  }

  if (neededSlots.includes('constraints')) {
    if (profile.scenarios !== undefined && profile.constraints !== undefined) {
      errors.push('give either "constraints" (one requirement set) or "scenarios" (several), not both');
    } else if (profile.scenarios !== undefined) {
      if (!Array.isArray(profile.scenarios) || profile.scenarios.length === 0 || profile.scenarios.length > MAX_SCENARIOS) {
        errors.push(`scenarios must be an array of 1-${MAX_SCENARIOS} requirement sets`);
      } else {
        const seen = new Set();
        profile.scenarios.forEach((scenario, i) => {
          const id = scenario?.id;
          if (typeof id !== 'string' || !SLUG_RE.test(id)) errors.push(`scenarios[${i}].id must be a lowercase slug`);
          else if (seen.has(id)) errors.push(`scenarios[${i}].id "${id}" is duplicated`);
          else seen.add(id);
          for (const lang of langs) checkList(errors, `scenarios[${i}].constraints.${lang}`, scenario?.constraints?.[lang]);
          checkSameLength(errors, `scenarios[${i}].constraints`, scenario?.constraints, langs);
        });
      }
    } else {
      for (const lang of langs) checkList(errors, `constraints.${lang}`, profile.constraints?.[lang]);
      checkSameLength(errors, 'constraints', profile.constraints, langs);
    }
  }

  const names = brandNames(profile);
  // "How does Acme compare with Acme" is never what the profile author meant.
  for (const lang of langs) {
    for (const competitor of Array.isArray(profile.competitors?.[lang]) ? profile.competitors[lang] : []) {
      if (typeof competitor === 'string' && names.some(n => n.toLowerCase() === competitor.trim().toLowerCase())) {
        errors.push(`competitors.${lang} lists the target brand itself ("${competitor.trim()}")`);
      }
    }
  }

  // Unbranded prompts must not name the target, in any language's spelling: a Chinese
  // requirement that says "兼容 Salesforce 插件" leaks the brand just as an English one does.
  // The slot values are checked, not the assembled sentence, so template words cannot combine
  // with a value into a false hit ("北美" + "的" is not the brand "美的").
  if (!allowBrandText) {
    const targets = [...names.map(name => ['brand', name]), ...distinctiveProductNames(profile).map(name => ['product', name])];
    const flag = (label, value) => {
      for (const [kind, name] of targets) {
        if (typeof value === 'string' && containsName(value, name)) {
          errors.push(`${label} contains the target ${kind} "${name}", which would make unbranded prompts name the target. Reword it, or pass --allow-brand-text if this is a coincidence (a common word that happens to be the name)`);
        }
      }
    };
    for (const lang of langs) {
      flag(`category.${lang}`, profile.category?.[lang]);
      flag(`market.${lang}`, profile.market?.[lang]);
      scenariosOf(profile).forEach((scenario, i) => {
        const where = Array.isArray(profile.scenarios) ? `scenarios[${i}].constraints.${lang}` : `constraints.${lang}`;
        for (const item of Array.isArray(scenario?.constraints?.[lang]) ? scenario.constraints[lang] : []) flag(where, item);
      });
    }
  }
  return errors;
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Short content hash of a profile. It is part of every prompt id, so editing any requirement produces new ids instead of silently mixing with old results. */
export function profileVersion(profile) {
  return createHash('sha256').update(canonicalJson(profile)).digest('hex').slice(0, 8);
}

/**
 * Instantiate every template for one profile. Returns { prompts, errors }; `prompts` is empty
 * whenever `errors` is not, so a half-valid set can never be scored by accident.
 */
export function instantiate(profile, templates, { languages = LANGUAGES, allowBrandText = false } = {}) {
  languages = [...new Set(languages)];
  const templateErrors = validateTemplates(templates);
  if (templateErrors.length) return { prompts: [], errors: templateErrors };
  const errors = validateProfile(profile, { languages, templates, allowBrandText });
  if (errors.length) return { prompts: [], errors };

  const version = profileVersion(profile);
  const base = `${profile.profile_id}@${version}`;
  const scenarios = scenariosOf(profile);
  const prompts = [];
  const sorted = [...templates].sort((a, b) => INTENT_IDS.indexOf(a.intent) - INTENT_IDS.indexOf(b.intent) || a.id.localeCompare(b.id));

  for (const template of sorted) {
    const branded = poolOf(template.intent) === 'branded';
    for (const scenario of branded ? [null] : scenarios) {
      for (const lang of languages) {
        const values = Object.fromEntries(Object.keys(SLOTS).map(slot => [slot, profile[slot]?.[lang]]));
        if (scenario) values.constraints = scenario.constraints[lang];
        const prompt = fill(template.text[lang], values, lang);
        const id = scenario ? `${base}:${scenario.id}:${template.id}:${lang}` : `${base}:${template.id}:${lang}`;
        if (/\{[^{}]*\}/.test(prompt)) errors.push(`${id}: unfilled placeholder or braces remain in "${prompt}"`);
        prompts.push({
          id,
          profile_id: profile.profile_id,
          profile_version: version,
          scenario: scenario ? scenario.id : '',
          template_id: template.id,
          industry: profile.industry,
          intent: template.intent,
          style: template.style,
          market: profile.market.code,
          lang,
          branded,
          prompt,
        });
      }
    }
  }
  return errors.length ? { prompts: [], errors } : { prompts, errors: [] };
}

export function renderInstantiatedCsv(prompts) {
  const header = ['id', 'profile_id', 'profile_version', 'scenario', 'template_id', 'industry', 'intent', 'style', 'market', 'lang', 'pool', 'prompt'];
  const rows = prompts.map(p => [p.id, p.profile_id, p.profile_version, p.scenario, p.template_id, p.industry, p.intent, p.style, p.market, p.lang, poolOf(p.intent), p.prompt].map(csvCell).join(','));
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
  const languages = [...new Set(options.languages || LANGUAGES)];
  return {
    errors: [],
    prompts,
    files: {
      'prompts.csv': renderInstantiatedCsv(prompts),
      'prompts.jsonl': renderInstantiatedJsonl(prompts),
      'scoring-sheet.csv': renderInstantiatedSheet(prompts, options),
      // The exact profile these prompts came from, to freeze alongside the evidence sheet.
      'profile.snapshot.json': `${JSON.stringify({ profile_version: profileVersion(profile), languages, profile }, null, 2)}\n`,
    },
  };
}

function parseCliArgs(argv) {
  const opts = { profilePath: null, out: null, languages: LANGUAGES, repeats: 3, allowBrandText: false };
  const valueOf = (flag, i) => {
    const value = argv[i];
    if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for ${flag}`);
    return value;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out') opts.out = valueOf(arg, ++i);
    else if (arg === '--langs') opts.languages = valueOf(arg, ++i).split(',').map(s => s.trim()).filter(Boolean);
    else if (arg === '--repeats') opts.repeats = Number(valueOf(arg, ++i));
    else if (arg === '--allow-brand-text') opts.allowBrandText = true;
    else if (arg.startsWith('-')) throw new Error(`Unknown option: ${arg}`);
    else if (opts.profilePath) throw new Error(`Unexpected extra argument: ${arg}`);
    else opts.profilePath = arg;
  }
  if (!opts.profilePath) throw new Error('Usage: node scripts/instantiate.mjs <profile.json> [--out <dir>] [--langs en,zh-CN] [--repeats 3] [--allow-brand-text]');
  if (!Number.isInteger(opts.repeats) || opts.repeats < 1 || opts.repeats > 10) throw new Error('--repeats must be an integer between 1 and 10');
  return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const opts = parseCliArgs(process.argv.slice(2));
    const profile = JSON.parse(await readFile(resolve(opts.profilePath), 'utf8'));
    const templates = JSON.parse(await readFile(join(ROOT, 'data', 'templates.json'), 'utf8'));
    const result = renderInstantiated(profile, templates, { languages: opts.languages, repeats: opts.repeats, allowBrandText: opts.allowBrandText });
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
    console.log(`Wrote ${result.prompts.length} prompts (${unbranded} unbranded, ${result.prompts.length - unbranded} branded) and a ${result.prompts.length * opts.repeats}-row scoring sheet to ${outDir} (profile version ${result.prompts[0].profile_version})`);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}
