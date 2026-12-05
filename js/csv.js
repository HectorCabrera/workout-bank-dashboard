// RFC-4180 CSV parser/serializer + canonical Gear & Primary Focus classifiers

export const CSV_HEADERS = [
  'Tier',
  'Tier Description',
  'Exercise',
  'Type',
  'Primary Focus',
  'Gear Options',
  'Ulnar-Nerve Modification'
];

export const TIER_ORDER = ['Beginner', 'Intermediate', 'Complex'];

export const DEFAULT_TIER_DESCRIPTIONS = {
  Beginner: 'Sedentary Baseline',
  Intermediate: 'Post-Beginner Phase',
  Complex: 'High Control & Full-Body Integration'
};

/**
 * Parse RFC-4180 CSV text into an array of row arrays, stripping UTF-8 BOM.
 */
export function parseCsvRows(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

/**
 * Generate a deterministic slug-like ID for an exercise.
 */
export function makeExerciseId(name, idx = 0) {
  const slug = String(name || 'exercise')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `ex-${slug || 'item'}-${idx}`;
}

/**
 * Parse CSV text into normalized Exercise objects matching the 7-column schema.
 */
export function parseExercisesFromCsv(csvText) {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one exercise row.');
  }

  const rawHeaders = rows[0].map((h) => h.trim().toLowerCase());
  const headerIndex = {};
  CSV_HEADERS.forEach((expected) => {
    const idx = rawHeaders.indexOf(expected.toLowerCase());
    headerIndex[expected] = idx;
  });

  if (headerIndex['Exercise'] === -1 || headerIndex['Tier'] === -1) {
    throw new Error('CSV is missing required headers (expected at least "Tier" and "Exercise").');
  }

  const seenIds = new Set();
  const exercises = [];

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const get = (col) => {
      const idx = headerIndex[col];
      return idx >= 0 && idx < cells.length ? cells[idx].trim() : '';
    };

    const name = get('Exercise');
    if (!name) continue;

    const rawTier = get('Tier');
    const tier = TIER_ORDER.find((t) => t.toLowerCase() === rawTier.toLowerCase()) || rawTier || 'Beginner';
    const tierDescription = get('Tier Description') || DEFAULT_TIER_DESCRIPTIONS[tier] || '';
    const type = get('Type') || 'Isometric';
    const primaryFocus = get('Primary Focus') || 'General conditioning';
    const gearOptions = get('Gear Options') || 'None';
    const ulnarModification = get('Ulnar-Nerve Modification') || 'Maintain neutral wrists and straight, unloaded elbows.';

    let id = makeExerciseId(name, r);
    let suffix = 1;
    while (seenIds.has(id)) {
      id = `${makeExerciseId(name, r)}-${suffix++}`;
    }
    seenIds.add(id);

    exercises.push({
      id,
      tier,
      tierDescription,
      exercise: name,
      type,
      primaryFocus,
      gearOptions,
      ulnarModification
    });
  }

  if (exercises.length === 0) {
    throw new Error('No valid exercise rows found in CSV.');
  }

  return exercises;
}

/**
 * Escape a single CSV cell per RFC-4180.
 */
function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serialize Exercise array back into RFC-4180 CSV with the exact 7-column schema.
 */
export function serializeExercisesToCsv(exercises) {
  const lines = [CSV_HEADERS.map(escapeCsvCell).join(',')];
  for (const ex of exercises) {
    lines.push(
      [
        ex.tier,
        ex.tierDescription,
        ex.exercise,
        ex.type,
        ex.primaryFocus,
        ex.gearOptions,
        ex.ulnarModification
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\r\n') + '\r\n';
}

/**
 * Classify movement Type into Isometric, Animalistic, or Hybrid (both).
 */
export function classifyType(typeStr) {
  const lower = String(typeStr || '').toLowerCase();
  const hasIso = lower.includes('isometric');
  const hasAni = lower.includes('animalistic');
  if (hasIso && hasAni) {
    return { isIsometric: true, isAnimalistic: true, isHybrid: true, kind: 'hybrid', shortLabel: 'HYBRID' };
  }
  if (hasAni) {
    return { isIsometric: false, isAnimalistic: true, isHybrid: false, kind: 'animalistic', shortLabel: 'ANIMALISTIC' };
  }
  return { isIsometric: true, isAnimalistic: false, isHybrid: false, kind: 'isometric', shortLabel: 'ISOMETRIC' };
}

/**
 * Normalize Gear Options string into canonical filter/equipment tokens.
 * Handles singular/plural and qualifiers ("single kettlebell", "(optional)", "or").
 */
export function parseGearTags(gearStr) {
  const raw = String(gearStr || '').trim();
  if (!raw) return ['None'];

  const parts = raw
    .split(/,|\bor\b/i)
    .map((p) => p.replace(/\(.*?\)/g, '').trim())
    .filter(Boolean);

  const canonical = new Set();
  for (const part of parts) {
    const low = part.toLowerCase();
    if (low === 'none' || low === 'bodyweight') {
      canonical.add('None');
    } else if (low === 'mat' || low.includes('yoga mat') || low.includes('exercise mat')) {
      canonical.add('Mat');
    } else if (low.includes('push-up handle') || low.includes('pushup handle')) {
      canonical.add('Push-up Handles');
    } else if (low.includes('yoga block')) {
      canonical.add('Yoga Blocks');
    } else if (low.includes('kettlebell')) {
      canonical.add('Kettlebell');
    } else if (low.includes('resistance bar')) {
      canonical.add('Resistance Bar');
    } else {
      // Preserve custom gear cleanly with Title Case
      canonical.add(part.replace(/\b\w/g, (m) => m.toUpperCase()));
    }
  }

  return canonical.size > 0 ? Array.from(canonical) : ['None'];
}

const FOCUS_RULES = [
  { tag: 'Core', re: /\b(core|anti-rotation|lateral core)\b/i },
  { tag: 'Shoulders & Back', re: /\b(shoulder|chest|upper-back|posture|thoracic)\b/i },
  { tag: 'Hips & Adductors', re: /\b(hip|pelvic|adductor)\b/i },
  { tag: 'Legs & Ankles', re: /\b(leg|knee|ankle|hamstring)\b/i },
  { tag: 'Posterior & Spine', re: /\b(posterior|spine)\b/i },
  { tag: 'Mobility & Flex', re: /\b(flexibility|mobility|rotational)\b/i },
  { tag: 'Balance & Control', re: /\b(balance|stability|control|coordination)\b/i },
  { tag: 'Strength & Grip', re: /\b(strength|tension|grip)\b/i },
  { tag: 'Endurance', re: /\b(endurance|conditioning|full-body)\b/i }
];

/**
 * Extract clean canonical Primary Focus tags for multi-filtering and day balance telemetry.
 */
export function parseFocusTags(focusStr) {
  const raw = String(focusStr || '').trim();
  if (!raw) return [];
  const tags = [];
  for (const rule of FOCUS_RULES) {
    if (rule.re.test(raw)) {
      tags.push(rule.tag);
    }
  }
  if (tags.length === 0) {
    // Fallback for custom focus categories added by user
    raw
      .split(/,|&|\//)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((tok) => tags.push(tok.replace(/\b\w/g, (m) => m.toUpperCase())));
  }
  return tags;
}

/**
 * Suggest a default hold time / reps prescription based on exercise type & name.
 */
export function defaultTargetForExercise(ex) {
  const info = classifyType(ex.type);
  const nameLower = String(ex.exercise || '').toLowerCase();
  if (nameLower.includes('crawl') || nameLower.includes('walk') || nameLower.includes('step')) {
    return '30s flow / 8 steps';
  }
  if (info.kind === 'animalistic') {
    return '6–8 controlled reps';
  }
  if (info.kind === 'hybrid') {
    return '30s hold';
  }
  return '30s hold';
}

