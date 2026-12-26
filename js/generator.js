// Rule-based dynamic 3-day weekly workout generator with controlled variety
// Pure client-side ES module (GitHub Pages & offline Android PWA compatible)

import { classifyType, parseGearTags, parseFocusTags } from './csv.js';

export const FOCUS_MODES = {
  full_body: {
    id: 'full_body',
    label: 'Full Body',
    desc: 'Balances Upper, Lower, and Core across all 3 days.'
  },
  lower_core: {
    id: 'lower_core',
    label: 'Lower Body + Core',
    desc: 'Prioritizes legs, hips, glutes, posterior chain, and core stability.'
  },
  upper_core: {
    id: 'upper_core',
    label: 'Upper Body + Core',
    desc: 'Prioritizes shoulders, chest, upper back, straight-arm support, and core.'
  }
};

export const MIX_BIASES = {
  balanced: { id: 'balanced', label: 'Balanced (50/50)', targetIsoRatio: 0.5 },
  iso: { id: 'iso', label: 'Isometric (~70%)', targetIsoRatio: 0.7 },
  ani: { id: 'ani', label: 'Animalistic (~70%)', targetIsoRatio: 0.3 }
};

/**
 * Classify an exercise into anatomical body regions (upper, lower, core).
 */
export function classifyBodyRegion(ex) {
  const text = `${ex.exercise || ''} ${ex.primaryFocus || ''}`.toLowerCase();

  const upper = /\b(shoulder|chest|upper-back|posture|thoracic|plank|crab|beast|pull-apart|bear crawl|scorpion|underswitch|kickthrough|lizard|arm)\b/.test(text);
  const lower = /\b(leg|knee|ankle|hamstring|hip|adductor|glute|squat|wall sit|bridge|horse stance|rdl|ape|cossack|lizard|pelvic|posterior)\b/.test(text);
  const core = /\b(core|anti-rotation|lateral core|hollow|plank|beast|bird-dog|suitcase|arch|superman|spine|pelvic|full-body|kickthrough|stability|coordination)\b/.test(text);

  return {
    upper: upper || (!lower && !core),
    lower,
    core: core || (!upper && !lower)
  };
}

/**
 * Determine if an exercise matches the chosen weekly focus mode.
 */
export function matchesFocusMode(ex, focusMode) {
  if (focusMode === 'full_body') return true;
  const reg = classifyBodyRegion(ex);
  if (focusMode === 'lower_core') return reg.lower || reg.core;
  if (focusMode === 'upper_core') return reg.upper || reg.core;
  return true;
}

/**
 * Auto-scale hold time / reps based on Tier and Type while respecting chosen setsPerExercise.
 */
export function getScaledPrescription(ex, autoScaleByTier = true, setsPerExercise = 3) {
  const tier = ex.tier || 'Beginner';
  const cls = classifyType(ex.type);
  const nameLower = String(ex.exercise || '').toLowerCase();
  const isFlow = /\b(crawl|walk|step|march)\b/.test(nameLower);
  const sets = Math.min(10, Math.max(1, parseInt(setsPerExercise, 10) || 3));

  if (!autoScaleByTier) {
    if (isFlow) return { sets, target: '30s flow / 8 steps' };
    if (cls.kind === 'animalistic') return { sets, target: '6–8 controlled reps' };
    return { sets, target: '30s hold' };
  }

  if (tier === 'Complex') {
    if (isFlow) return { sets, target: '45s flow / 12 steps' };
    if (cls.kind === 'animalistic') return { sets, target: '10–12 controlled reps' };
    return { sets, target: '45s hold' };
  }

  if (tier === 'Intermediate') {
    if (isFlow) return { sets, target: '40s flow / 10 steps' };
    if (cls.kind === 'animalistic') return { sets, target: '8–10 controlled reps' };
    return { sets, target: '40s hold' };
  }

  // Beginner
  if (isFlow) return { sets, target: '30s flow / 8 steps' };
  if (cls.kind === 'animalistic') return { sets, target: '6–8 controlled reps' };
  return { sets, target: '30s hold' };
}

/**
 * Filter candidate pool by unlocked tiers and optional selected gear set.
 */
export function getEligiblePool(bank, unlockedTiers, selectedGearSet = null) {
  const unlocked = bank.filter((ex) => Boolean(unlockedTiers[ex.tier]));
  if (!selectedGearSet || selectedGearSet.size === 0) return unlocked;

  return unlocked.filter((ex) => {
    const tags = parseGearTags(ex.gearOptions);
    // Match if exercise uses any selected gear OR requires "None" (always available)
    return tags.some((t) => selectedGearSet.has(t) || t === 'None');
  });
}

/**
 * Generate a rule-balanced 3-day weekly plan with controlled randomness.
 * @param {object} opts
 * @param {Array} opts.bank - Full exercise bank
 * @param {object} opts.unlockedTiers - { Beginner, Intermediate, Complex }
 * @param {'full_body'|'lower_core'|'upper_core'} opts.focusMode
 * @param {number} opts.perDay - 3, 4, 5, or 6
 * @param {'balanced'|'iso'|'ani'} opts.mixBias
 * @param {boolean} opts.autoScaleByTier
 * @param {Set<string>|null} opts.selectedGear
 */
export function generateWeeklyPlan({
  bank,
  unlockedTiers,
  dayKeys = ['day1', 'day2', 'day3'],
  focusMode = 'full_body',
  perDay = 5,
  setsPerExercise = 3,
  mixBias = 'balanced',
  autoScaleByTier = true,
  selectedGear = null
}) {
  const pool = getEligiblePool(bank, unlockedTiers, selectedGear);
  if (pool.length === 0) {
    return { ok: false, reason: 'No unlocked exercises match your selected equipment.', days: null };
  }

  const targetCount = Math.min(Math.max(1, Number(perDay) || 5), pool.length);
  const focusPool = pool.filter((ex) => matchesFocusMode(ex, focusMode));
  const targetIsoRatio = MIX_BIASES[mixBias]?.targetIsoRatio ?? 0.5;
  const activeUnlockedTierCount = Object.values(unlockedTiers).filter(Boolean).length;

  const weekUsageCount = new Map(); // exerciseId -> times used across week
  const days = {};
  for (const dk of dayKeys) days[dk] = [];

  for (const dayKey of dayKeys) {
    const chosen = [];
    const chosenIds = new Set();
    const todayFocusTags = new Set();
    const todayTierCounts = { Beginner: 0, Intermediate: 0, Complex: 0 };
    let todayUpper = 0;
    let todayLower = 0;
    let todayCore = 0;
    let todayIsoWeight = 0;
    let todayTotalWeight = 0;

    for (let slot = 0; slot < targetCount; slot++) {
      // Prefer focus-matching candidates not yet used today; fallback to entire pool if focusPool exhausted
      let candidates = focusPool.filter((ex) => !chosenIds.has(ex.id));
      let usedFallback = false;
      if (candidates.length === 0) {
        candidates = pool.filter((ex) => !chosenIds.has(ex.id));
        usedFallback = true;
      }
      if (candidates.length === 0) break;

      let bestEx = null;
      let bestScore = -Infinity;

      for (const ex of candidates) {
        let score = 0;
        const reg = classifyBodyRegion(ex);
        const cls = classifyType(ex.type);
        const exFocus = parseFocusTags(ex.primaryFocus);
        const usedInWeek = weekUsageCount.get(ex.id) || 0;

        // 1. Weekly deduplication: strongly prefer exercises not yet scheduled on earlier days
        score += usedInWeek === 0 ? 34 : Math.max(0, 14 - usedInWeek * 10);

        // 2. Focus mode & region balance within today
        if (!usedFallback) score += 24;

        if (focusMode === 'full_body') {
          if (reg.upper && todayUpper === 0) score += 22;
          if (reg.lower && todayLower === 0) score += 22;
          if (reg.core && todayCore === 0) score += 18;
          // Mildly balance upper vs lower counts across the day
          if (reg.upper && todayUpper <= todayLower) score += 8;
          if (reg.lower && todayLower <= todayUpper) score += 8;
        } else if (focusMode === 'lower_core') {
          if (reg.lower && todayLower <= todayCore) score += 24;
          if (reg.core && todayCore < todayLower) score += 20;
          if (reg.lower) score += 10;
        } else if (focusMode === 'upper_core') {
          if (reg.upper && todayUpper <= todayCore) score += 24;
          if (reg.core && todayCore < todayUpper) score += 20;
          if (reg.upper) score += 10;
        }

        // 3. Isometric vs. Animalistic mix alignment
        const exIsoW = cls.isHybrid ? 0.5 : cls.isIsometric ? 1.0 : 0.0;
        const nextIsoRatio = (todayIsoWeight + exIsoW) / (todayTotalWeight + 1);
        const distFromTarget = Math.abs(nextIsoRatio - targetIsoRatio);
        score += (1 - distFromTarget) * 28;

        // 4. Primary Focus diversity within today
        const newFocusCount = exFocus.filter((f) => !todayFocusTags.has(f)).length;
        score += Math.min(newFocusCount, 2) * 8;

        // 5. Tier spread when multiple tiers are unlocked
        if (activeUnlockedTierCount > 1) {
          const tCount = todayTierCounts[ex.tier] || 0;
          if (tCount === 0) score += 12;
          else if (tCount === 1) score += 4;
        }

        // 6. Controlled randomness so regenerating yields fresh balanced plans
        score += Math.random() * 14;

        if (score > bestScore) {
          bestScore = score;
          bestEx = ex;
        }
      }

      if (!bestEx) break;

      const reg = classifyBodyRegion(bestEx);
      const cls = classifyType(bestEx.type);
      const rx = getScaledPrescription(bestEx, autoScaleByTier, setsPerExercise);

      chosen.push({
        uid: `sched-${dayKey}-${Date.now()}-${slot}-${Math.random().toString(36).slice(2, 6)}`,
        exerciseId: bestEx.id,
        sets: rx.sets,
        target: rx.target
      });

      chosenIds.add(bestEx.id);
      weekUsageCount.set(bestEx.id, (weekUsageCount.get(bestEx.id) || 0) + 1);
      parseFocusTags(bestEx.primaryFocus).forEach((f) => todayFocusTags.add(f));
      todayTierCounts[bestEx.tier] = (todayTierCounts[bestEx.tier] || 0) + 1;
      if (reg.upper) todayUpper++;
      if (reg.lower) todayLower++;
      if (reg.core) todayCore++;
      todayIsoWeight += cls.isHybrid ? 0.5 : cls.isIsometric ? 1.0 : 0.0;
      todayTotalWeight += 1;
    }

    days[dayKey] = chosen;
  }

  return {
    ok: true,
    days,
    poolSize: pool.length,
    focusPoolSize: focusPool.length,
    perDayActual: targetCount
  };
}
