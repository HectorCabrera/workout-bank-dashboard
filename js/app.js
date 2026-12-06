import {
  TIER_ORDER,
  DEFAULT_TIER_DESCRIPTIONS,
  parseExercisesFromCsv,
  serializeExercisesToCsv,
  classifyType,
  parseGearTags,
  parseFocusTags,
  defaultTargetForExercise,
  makeExerciseId
} from './csv.js';
import { SEED_CSV_TEXT } from './seed-data.js';
import {
  createDefaultUnlockedTiers,
  createDefaultWeekly,
  createDefaultSession,
  loadSavedBank,
  saveBank,
  loadUnlockedTiers,
  saveUnlockedTiers,
  loadWeekly,
  saveWeekly,
  loadSessionState,
  saveSessionState,
  loadUiPrefs,
  saveUiPrefs,
  clearAllSavedData
} from './storage.js';
import {
  AudioBeeper,
  GuidedWorkoutTimer,
  parseHoldSecondsFromTarget
} from './chronometer.js';
import {
  FOCUS_MODES,
  getEligiblePool,
  matchesFocusMode,
  generateWeeklyPlan
} from './generator.js';

// ============================================================================
// Application State
// ============================================================================
const state = {
  bank: [],
  unlockedTiers: createDefaultUnlockedTiers(),
  weekly: createDefaultWeekly(),
  session: createDefaultSession(),
  filters: {
    search: '',
    tiers: new Set(),
    types: new Set(),
    gear: new Set(),
    focus: new Set()
  },
  ui: {
    layoutMode: 'split',
    mobileTab: 'bank',
    mobileDay: 'day1'
  },
  pendingImport: null,
  armedDeleteId: null,
  armedClearWeek: false,
  armedFactoryReset: false,
  dragPayload: null,
  deferredInstallPrompt: null,
  generator: {
    focusMode: 'full_body',
    perDay: 5,
    mixBias: 'balanced',
    autoScaleByTier: true,
    selectedGear: new Set()
  },
  timer: {
    activeUid: null,
    holdOverrideSec: null
  }
};

const DAY_KEYS = ['day1', 'day2', 'day3'];

// ============================================================================
// DOM References
// ============================================================================
const el = {
  workspace: document.getElementById('workspace'),
  tierSwitches: document.getElementById('tierSwitches'),
  progressionTelemetryText: document.getElementById('progressionTelemetryText'),
  progressionFill: document.getElementById('progressionFill'),
  bankCountChip: document.getElementById('bankCountChip'),
  searchInput: document.getElementById('searchInput'),
  btnClearSearch: document.getElementById('btnClearSearch'),
  btnResetFilters: document.getElementById('btnResetFilters'),
  filterTierChips: document.getElementById('filterTierChips'),
  filterTypeChips: document.getElementById('filterTypeChips'),
  filterGearChips: document.getElementById('filterGearChips'),
  filterFocusChips: document.getElementById('filterFocusChips'),
  sealedBanner: document.getElementById('sealedBanner'),
  bankList: document.getElementById('bankList'),
  weeklyTotalChip: document.getElementById('weeklyTotalChip'),
  kpiTotalEx: document.getElementById('kpiTotalEx'),
  kpiTotalSets: document.getElementById('kpiTotalSets'),
  kpiWeeklyMix: document.getElementById('kpiWeeklyMix'),
  weeklyBoard: document.getElementById('weeklyBoard'),
  mobileDayTabs: document.getElementById('mobileDayTabs'),
  mobDay1Cnt: document.getElementById('mobDay1Cnt'),
  mobDay2Cnt: document.getElementById('mobDay2Cnt'),
  mobDay3Cnt: document.getElementById('mobDay3Cnt'),
  mobNavWeeklyCnt: document.getElementById('mobNavWeeklyCnt'),
  syncStatusText: document.getElementById('syncStatusText'),
  btnAddExercise: document.getElementById('btnAddExercise'),
  btnImportCsv: document.getElementById('btnImportCsv'),
  btnExportCsv: document.getElementById('btnExportCsv'),
  btnInstallPwa: document.getElementById('btnInstallPwa'),
  btnSystemModal: document.getElementById('btnSystemModal'),
  btnStarterPlan: document.getElementById('btnStarterPlan'),
  btnClearWeek: document.getElementById('btnClearWeek'),
  // Modals
  exerciseModal: document.getElementById('exerciseModal'),
  exerciseModalTitle: document.getElementById('exerciseModalTitle'),
  exerciseForm: document.getElementById('exerciseForm'),
  exId: document.getElementById('exId'),
  exName: document.getElementById('exName'),
  exTier: document.getElementById('exTier'),
  exType: document.getElementById('exType'),
  exTierDesc: document.getElementById('exTierDesc'),
  exFocus: document.getElementById('exFocus'),
  exGear: document.getElementById('exGear'),
  exUlnar: document.getElementById('exUlnar'),
  gearQuickPick: document.getElementById('gearQuickPick'),
  importModal: document.getElementById('importModal'),
  csvFileInput: document.getElementById('csvFileInput'),
  importPreview: document.getElementById('importPreview'),
  btnConfirmImport: document.getElementById('btnConfirmImport'),
  systemModal: document.getElementById('systemModal'),
  btnSysExport: document.getElementById('btnSysExport'),
  btnSysImport: document.getElementById('btnSysImport'),
  btnResetBankDefault: document.getElementById('btnResetBankDefault'),
  btnFactoryReset: document.getElementById('btnFactoryReset'),
  mobNavSystem: document.getElementById('mobNavSystem'),
  toastRegion: document.getElementById('toastRegion'),
  // Session Tracker & Chronometer
  sessionPane: document.getElementById('sessionPane'),
  sessionProgressChip: document.getElementById('sessionProgressChip'),
  sessionDaySelector: document.getElementById('sessionDaySelector'),
  sessionSelectedDayLabel: document.getElementById('sessionSelectedDayLabel'),
  sessionPctLabel: document.getElementById('sessionPctLabel'),
  sessionProgressFill: document.getElementById('sessionProgressFill'),
  sessionExerciseList: document.getElementById('sessionExerciseList'),
  sessionBriefCard: document.getElementById('sessionBriefCard'),
  btnSessionGoBuilder: document.getElementById('btnSessionGoBuilder'),
  btnResetSessionProgress: document.getElementById('btnResetSessionProgress'),
  chronoCard: document.getElementById('chronoCard'),
  chronoStatusBadge: document.getElementById('chronoStatusBadge'),
  timerActiveTitle: document.getElementById('timerActiveTitle'),
  timerActiveSub: document.getElementById('timerActiveSub'),
  chronoRingProgress: document.getElementById('chronoRingProgress'),
  chronoTimeDisplay: document.getElementById('chronoTimeDisplay'),
  chronoSubAlert: document.getElementById('chronoSubAlert'),
  chronoElapsedDisplay: document.getElementById('chronoElapsedDisplay'),
  btnRepFinishSet: document.getElementById('btnRepFinishSet'),
  btnChronoStart: document.getElementById('btnChronoStart'),
  btnChronoStop: document.getElementById('btnChronoStop'),
  btnChronoSkip: document.getElementById('btnChronoSkip'),
  btnChronoReset: document.getElementById('btnChronoReset'),
  timerNextUpBox: document.getElementById('timerNextUpBox'),
  btnHoldMinus: document.getElementById('btnHoldMinus'),
  btnHoldPlus: document.getElementById('btnHoldPlus'),
  timerHoldVal: document.getElementById('timerHoldVal'),
  setRestGroup: document.getElementById('setRestGroup'),
  exRestGroup: document.getElementById('exRestGroup'),
  btnPrepToggle: document.getElementById('btnPrepToggle'),
  btnChronoMute: document.getElementById('btnChronoMute'),
  btnChronoTestBeep: document.getElementById('btnChronoTestBeep'),
  // Dynamic Plan Generator Modal
  generatorModal: document.getElementById('generatorModal'),
  genFocusOptions: document.getElementById('genFocusOptions'),
  genPerDayGroup: document.getElementById('genPerDayGroup'),
  genMixGroup: document.getElementById('genMixGroup'),
  genGearChips: document.getElementById('genGearChips'),
  btnGenAllGear: document.getElementById('btnGenAllGear'),
  genAutoScale: document.getElementById('genAutoScale'),
  genTelemetryBox: document.getElementById('genTelemetryBox'),
  btnRunGenerator: document.getElementById('btnRunGenerator')
};

const CHRONO_RING_CIRCUMFERENCE = 2 * Math.PI * 86; // ~540.354
const beeper = new AudioBeeper();

const chronometer = new GuidedWorkoutTimer({
  beeper,
  onTick(snap) {
    renderChronoSnapshot(snap);
  },
  onPhaseComplete(finishedPhase, meta) {
    handleTimerPhaseComplete(finishedPhase, meta);
  }
});

// ============================================================================
// Utilities
// ============================================================================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, variant = 'cyan') {
  const toast = document.createElement('div');
  toast.className = `toast${variant === 'amber' ? ' amber' : ''}`;
  toast.textContent = message;
  el.toastRegion.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
    toast.style.transition = 'opacity 180ms ease, transform 180ms ease';
    setTimeout(() => toast.remove(), 200);
  }, 2800);
}

function flashSyncIndicator() {
  el.syncStatusText.textContent = 'Synced';
  setTimeout(() => {
    el.syncStatusText.textContent = 'Local Synced';
  }, 900);
}

function persistAll() {
  saveBank(state.bank);
  saveUnlockedTiers(state.unlockedTiers);
  saveWeekly(state.weekly);
  saveSessionState(state.session);
  saveUiPrefs(state.ui);
  flashSyncIndicator();
}

function getExerciseById(id) {
  return state.bank.find((ex) => ex.id === id) || null;
}

function getAccessibleExercises() {
  return state.bank.filter((ex) => Boolean(state.unlockedTiers[ex.tier]));
}

function getFilteredExercises() {
  const accessible = getAccessibleExercises();
  const q = state.filters.search.trim().toLowerCase();

  return accessible.filter((ex) => {
    if (state.filters.tiers.size > 0 && !state.filters.tiers.has(ex.tier)) {
      return false;
    }

    if (state.filters.types.size > 0) {
      const cls = classifyType(ex.type);
      let matched = false;
      if (state.filters.types.has('Isometric') && cls.isIsometric) matched = true;
      if (state.filters.types.has('Animalistic') && cls.isAnimalistic) matched = true;
      if (state.filters.types.has('Hybrid') && cls.isHybrid) matched = true;
      if (!matched) return false;
    }

    if (state.filters.gear.size > 0) {
      const exGear = parseGearTags(ex.gearOptions);
      const hasGear = exGear.some((g) => state.filters.gear.has(g));
      if (!hasGear) return false;
    }

    if (state.filters.focus.size > 0) {
      const exFocus = parseFocusTags(ex.primaryFocus);
      const hasFocus = exFocus.some((f) => state.filters.focus.has(f));
      if (!hasFocus) return false;
    }

    if (q) {
      const haystack = [
        ex.exercise,
        ex.tier,
        ex.tierDescription,
        ex.type,
        ex.primaryFocus,
        ex.gearOptions,
        ex.ulnarModification
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

function getScheduledCountInDay(dayKey, exerciseId) {
  return state.weekly[dayKey].items.filter((item) => item.exerciseId === exerciseId).length;
}

function computeDayBalance(day) {
  let isoWeight = 0;
  let aniWeight = 0;
  let pureIso = 0;
  let pureAni = 0;
  let hybrid = 0;
  let totalSets = 0;
  const focusSet = new Set();
  const gearSet = new Set();

  for (const item of day.items) {
    const ex = getExerciseById(item.exerciseId);
    if (!ex) continue;
    totalSets += Math.max(1, Number(item.sets) || 1);

    const cls = classifyType(ex.type);
    if (cls.isHybrid) {
      hybrid++;
      isoWeight += 0.5;
      aniWeight += 0.5;
    } else if (cls.isAnimalistic) {
      pureAni++;
      aniWeight += 1;
    } else {
      pureIso++;
      isoWeight += 1;
    }

    parseFocusTags(ex.primaryFocus).forEach((f) => focusSet.add(f));
    parseGearTags(ex.gearOptions).forEach((g) => gearSet.add(g));
  }

  const totalCount = pureIso + pureAni + hybrid;
  const isoPct = totalCount > 0 ? Math.round((isoWeight / totalCount) * 100) : 0;
  const aniPct = totalCount > 0 ? 100 - isoPct : 0;

  // For required equipment, drop "None" if actual gear is required
  if (gearSet.size > 1 && gearSet.has('None')) {
    gearSet.delete('None');
  }

  return {
    totalCount,
    totalSets,
    pureIso,
    pureAni,
    hybrid,
    isoPct,
    aniPct,
    pureIsoPct: totalCount > 0 ? (pureIso / totalCount) * 100 : 0,
    hybridPct: totalCount > 0 ? (hybrid / totalCount) * 100 : 0,
    pureAniPct: totalCount > 0 ? (pureAni / totalCount) * 100 : 0,
    focusAreas: Array.from(focusSet),
    equipment: gearSet.size > 0 ? Array.from(gearSet) : []
  };
}

// ============================================================================
// Rendering
// ============================================================================
function renderProgressionBar() {
  const tierMeta = [
    { tier: 'Beginner', code: 'T-01', desc: DEFAULT_TIER_DESCRIPTIONS.Beginner },
    { tier: 'Intermediate', code: 'T-02', desc: DEFAULT_TIER_DESCRIPTIONS.Intermediate },
    { tier: 'Complex', code: 'T-03', desc: DEFAULT_TIER_DESCRIPTIONS.Complex }
  ];

  const total = state.bank.length;
  const accessibleCount = getAccessibleExercises().length;
  const pct = total > 0 ? Math.round((accessibleCount / total) * 100) : 0;

  el.tierSwitches.innerHTML = tierMeta
    .map(({ tier, code, desc }) => {
      const unlocked = Boolean(state.unlockedTiers[tier]);
      const count = state.bank.filter((ex) => ex.tier === tier).length;
      return `
        <button
          type="button"
          class="tier-toggle ${unlocked ? 'unlocked' : 'locked'}"
          data-tier="${tier}"
          aria-pressed="${unlocked}"
          title="${unlocked ? `Lock ${tier} tier` : `Unlock ${tier} tier`}"
        >
          <div class="tier-toggle-info">
            <span class="tier-code">${code} // ${count} MOVES</span>
            <span class="tier-label">${tier}</span>
            <span class="tier-desc-mini">${escapeHtml(desc)}</span>
          </div>
          <span class="tier-status-badge">${unlocked ? 'UNLOCKED' : 'SEALED'}</span>
        </button>
      `;
    })
    .join('');

  el.progressionTelemetryText.innerHTML = `ACCESSIBLE: <strong>${accessibleCount}</strong> / ${total}`;
  el.progressionFill.style.width = `${pct}%`;
}

function renderFilterChips() {
  // Tier Chips
  el.filterTierChips.innerHTML = TIER_ORDER.map((tier) => {
    const unlocked = Boolean(state.unlockedTiers[tier]);
    const active = state.filters.tiers.has(tier) && unlocked;
    const accent = tier === 'Intermediate' ? 'teal' : tier === 'Complex' ? 'amber' : 'cyan';
    return `
      <button
        type="button"
        class="filter-chip${active ? ' active' : ''}${!unlocked ? ' sealed' : ''}"
        data-filter-kind="tiers"
        data-filter-val="${escapeHtml(tier)}"
        data-chip-accent="${accent}"
        ${!unlocked ? 'disabled title="Unlock this tier in Progression Control above"' : ''}
      >${escapeHtml(tier)}${!unlocked ? ' [LOCKED]' : ''}</button>
    `;
  }).join('');

  // Type Chips
  const types = [
    { label: 'Isometric', accent: 'cyan' },
    { label: 'Animalistic', accent: 'teal' },
    { label: 'Hybrid', accent: 'hybrid' }
  ];
  el.filterTypeChips.innerHTML = types
    .map(({ label, accent }) => {
      const active = state.filters.types.has(label);
      return `
        <button
          type="button"
          class="filter-chip${active ? ' active' : ''}"
          data-filter-kind="types"
          data-filter-val="${label}"
          data-chip-accent="${accent}"
        >${label}</button>
      `;
    })
    .join('');

  // Gear Chips (canonical order + any custom gear from bank)
  const preferredGear = ['None', 'Mat', 'Push-up Handles', 'Yoga Blocks', 'Kettlebell', 'Resistance Bar'];
  const discoveredGear = new Set();
  state.bank.forEach((ex) => parseGearTags(ex.gearOptions).forEach((g) => discoveredGear.add(g)));
  const orderedGear = [
    ...preferredGear.filter((g) => discoveredGear.has(g)),
    ...Array.from(discoveredGear).filter((g) => !preferredGear.includes(g)).sort()
  ];

  el.filterGearChips.innerHTML = orderedGear
    .map((gear) => {
      const active = state.filters.gear.has(gear);
      return `
        <button
          type="button"
          class="filter-chip${active ? ' active' : ''}"
          data-filter-kind="gear"
          data-filter-val="${escapeHtml(gear)}"
        >${escapeHtml(gear)}</button>
      `;
    })
    .join('');

  // Primary Focus Chips (dynamically collected from bank)
  const preferredFocus = [
    'Core',
    'Shoulders & Back',
    'Hips & Adductors',
    'Legs & Ankles',
    'Posterior & Spine',
    'Mobility & Flex',
    'Balance & Control',
    'Strength & Grip',
    'Endurance'
  ];
  const discoveredFocus = new Set();
  state.bank.forEach((ex) => parseFocusTags(ex.primaryFocus).forEach((f) => discoveredFocus.add(f)));
  const orderedFocus = [
    ...preferredFocus.filter((f) => discoveredFocus.has(f)),
    ...Array.from(discoveredFocus).filter((f) => !preferredFocus.includes(f)).sort()
  ];

  el.filterFocusChips.innerHTML = orderedFocus
    .map((focus) => {
      const active = state.filters.focus.has(focus);
      return `
        <button
          type="button"
          class="filter-chip${active ? ' active' : ''}"
          data-filter-kind="focus"
          data-filter-val="${escapeHtml(focus)}"
        >${escapeHtml(focus)}</button>
      `;
    })
    .join('');

  el.btnClearSearch.hidden = state.filters.search.length === 0;
}

function renderSealedBanner() {
  const lockedTiers = TIER_ORDER.filter((t) => !state.unlockedTiers[t]);
  const sealedCount = state.bank.filter((ex) => !state.unlockedTiers[ex.tier]).length;

  if (sealedCount === 0 || lockedTiers.length === 0) {
    el.sealedBanner.hidden = true;
    return;
  }

  el.sealedBanner.hidden = false;
  el.sealedBanner.innerHTML = `
    <span><strong>${sealedCount}</strong> exercise${sealedCount === 1 ? '' : 's'} sealed by Progression Control (${lockedTiers.join(', ')}).</span>
    <span style="display:flex; gap:6px; flex-wrap:wrap;">
      ${lockedTiers
        .map(
          (t) =>
            `<button type="button" class="btn btn-sm btn-amber" data-quick-unlock="${t}">Unlock ${t}</button>`
        )
        .join('')}
    </span>
  `;
}

function renderBankList() {
  const accessible = getAccessibleExercises();
  const filtered = getFilteredExercises();
  el.bankCountChip.textContent = `${filtered.length} / ${accessible.length}`;

  if (accessible.length === 0) {
    el.bankList.innerHTML = `
      <div class="empty-state">
        <span class="micro-label">PROGRESSION GATE ACTIVE</span>
        <p>All exercise tiers are currently sealed. Unlock <strong>Beginner</strong>, <strong>Intermediate</strong>, or <strong>Complex</strong> above to view movements.</p>
        <button type="button" class="btn btn-primary" data-quick-unlock="Beginner">Unlock Beginner Tier</button>
      </div>
    `;
    return;
  }

  if (filtered.length === 0) {
    el.bankList.innerHTML = `
      <div class="empty-state">
        <span class="micro-label">ZERO TELEMETRY MATCHES</span>
        <p>No unlocked exercises match your current filter combination.</p>
        <button type="button" class="btn btn-primary" id="btnEmptyResetFilters">Reset All Filters</button>
      </div>
    `;
    return;
  }

  el.bankList.innerHTML = filtered
    .map((ex) => {
      const cls = classifyType(ex.type);
      const d1 = getScheduledCountInDay('day1', ex.id);
      const d2 = getScheduledCountInDay('day2', ex.id);
      const d3 = getScheduledCountInDay('day3', ex.id);
      const isArmedDelete = state.armedDeleteId === ex.id;

      return `
        <article class="exercise-card" role="listitem" draggable="true" data-exercise-id="${escapeHtml(ex.id)}">
          <div class="card-top">
            <div class="card-title-wrap">
              <h3 class="card-title">${escapeHtml(ex.exercise)}</h3>
              <div class="card-badges">
                <span class="badge badge-tier-${escapeHtml(ex.tier)}">${escapeHtml(ex.tier)}</span>
                <span class="badge badge-type-${cls.kind}">${escapeHtml(ex.type)}</span>
                ${ex.tierDescription ? `<span class="tier-desc-inline">// ${escapeHtml(ex.tierDescription)}</span>` : ''}
              </div>
            </div>
            <div class="card-crud-actions">
              <button type="button" class="btn btn-sm btn-ghost" data-edit-ex="${escapeHtml(ex.id)}" title="Edit exercise">Edit</button>
              <button type="button" class="btn btn-sm ${isArmedDelete ? 'btn-danger' : 'btn-ghost'}" data-delete-ex="${escapeHtml(ex.id)}" title="Delete exercise">${isArmedDelete ? 'Confirm?' : 'Del'}</button>
            </div>
          </div>

          <div class="card-meta-grid">
            <div class="meta-cell">
              <span class="micro-label">Primary Focus</span>
              <span class="meta-val">${escapeHtml(ex.primaryFocus)}</span>
            </div>
            <div class="meta-cell">
              <span class="micro-label">Gear Options</span>
              <span class="meta-val">${escapeHtml(ex.gearOptions)}</span>
            </div>
          </div>

          <div class="ulnar-box" aria-label="Ulnar-Nerve Modification">
            <div class="ulnar-label">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                <path d="M12 2L3 7v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-9-5z"></path>
                <line x1="12" y1="8" x2="12" y2="13"></line>
                <circle cx="12" cy="16.5" r="0.8" fill="currentColor"></circle>
              </svg>
              <span>Ulnar-Nerve Modification</span>
            </div>
            <div class="ulnar-text">${escapeHtml(ex.ulnarModification)}</div>
          </div>

          <div class="card-footer">
            <span class="drag-hint" title="Drag this card onto Day 1, Day 2, or Day 3">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="4" r="1.2"/><circle cx="11" cy="4" r="1.2"/>
                <circle cx="5" cy="8" r="1.2"/><circle cx="11" cy="8" r="1.2"/>
                <circle cx="5" cy="12" r="1.2"/><circle cx="11" cy="12" r="1.2"/>
              </svg>
              DRAG OR ASSIGN
            </span>
            <div class="quick-add-group">
              <button type="button" class="quick-day-btn${d1 > 0 ? ' in-day' : ''}" data-add-to-day="day1" data-ex-id="${escapeHtml(ex.id)}">+D1${d1 > 0 ? ` (${d1})` : ''}</button>
              <button type="button" class="quick-day-btn${d2 > 0 ? ' in-day' : ''}" data-add-to-day="day2" data-ex-id="${escapeHtml(ex.id)}">+D2${d2 > 0 ? ` (${d2})` : ''}</button>
              <button type="button" class="quick-day-btn${d3 > 0 ? ' in-day' : ''}" data-add-to-day="day3" data-ex-id="${escapeHtml(ex.id)}">+D3${d3 > 0 ? ` (${d3})` : ''}</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderWeeklyBoard() {
  let weeklyExCount = 0;
  let weeklySetCount = 0;
  let weekIsoW = 0;
  let weekAniW = 0;

  DAY_KEYS.forEach((dk) => {
    const day = state.weekly[dk];
    const bal = computeDayBalance(day);
    weeklyExCount += bal.totalCount;
    weeklySetCount += bal.totalSets;
    weekIsoW += bal.pureIso + bal.hybrid * 0.5;
    weekAniW += bal.pureAni + bal.hybrid * 0.5;
  });

  el.weeklyTotalChip.textContent = `${weeklyExCount} MOVE${weeklyExCount === 1 ? '' : 'S'}`;
  el.kpiTotalEx.textContent = String(weeklyExCount);
  el.kpiTotalSets.textContent = String(weeklySetCount);
  if (weeklyExCount > 0) {
    const wIsoPct = Math.round((weekIsoW / weeklyExCount) * 100);
    const wAniPct = 100 - wIsoPct;
    el.kpiWeeklyMix.innerHTML = `<span style="color:var(--cyan-bright)">${wIsoPct}%</span> / <span style="color:var(--teal)">${wAniPct}%</span>`;
  } else {
    el.kpiWeeklyMix.textContent = '—';
  }

  // Update mobile tab counts
  el.mobDay1Cnt.textContent = `(${state.weekly.day1.items.length})`;
  el.mobDay2Cnt.textContent = `(${state.weekly.day2.items.length})`;
  el.mobDay3Cnt.textContent = `(${state.weekly.day3.items.length})`;
  el.mobNavWeeklyCnt.textContent = String(weeklyExCount);

  el.btnClearWeek.textContent = state.armedClearWeek ? 'Confirm Clear?' : 'Clear Week';
  el.btnClearWeek.className = state.armedClearWeek ? 'btn btn-sm btn-danger' : 'btn btn-sm btn-ghost';

  el.weeklyBoard.innerHTML = DAY_KEYS.map((dayKey) => {
    const day = state.weekly[dayKey];
    const bal = computeDayBalance(day);
    const isMobActive = state.ui.mobileDay === dayKey;

    const itemsHtml =
      day.items.length === 0
        ? `
          <div class="day-empty">
            <div class="day-empty-icon">+</div>
            <div>DROP EXERCISES HERE</div>
            <div style="font-size:10px; color:var(--text-dim);">or click +${dayKey.replace('day', 'D')} on any bank card</div>
          </div>
        `
        : day.items
            .map((item, idx) => {
              const ex = getExerciseById(item.exerciseId);
              if (!ex) return '';
              const cls = classifyType(ex.type);
              return `
                <div
                  class="scheduled-item"
                  draggable="true"
                  data-sched-uid="${escapeHtml(item.uid)}"
                  data-sched-day="${dayKey}"
                  data-sched-idx="${idx}"
                >
                  <div class="sched-top">
                    <div style="min-width:0;">
                      <div class="sched-title">${escapeHtml(ex.exercise)}</div>
                      <div class="card-badges" style="margin-top:3px;">
                        <span class="badge badge-tier-${escapeHtml(ex.tier)}">${escapeHtml(ex.tier)}</span>
                        <span class="badge badge-type-${cls.kind}">${cls.shortLabel}</span>
                      </div>
                    </div>
                    <div class="sched-controls">
                      <button type="button" class="sched-icon-btn" data-move-item="up" data-day="${dayKey}" data-uid="${escapeHtml(item.uid)}" ${idx === 0 ? 'disabled style="opacity:0.3;"' : ''} title="Move up">&uarr;</button>
                      <button type="button" class="sched-icon-btn" data-move-item="down" data-day="${dayKey}" data-uid="${escapeHtml(item.uid)}" ${idx === day.items.length - 1 ? 'disabled style="opacity:0.3;"' : ''} title="Move down">&darr;</button>
                      <button type="button" class="sched-icon-btn remove" data-remove-item="true" data-day="${dayKey}" data-uid="${escapeHtml(item.uid)}" title="Remove from day">&times;</button>
                    </div>
                  </div>

                  <div class="prescription-row">
                    <div class="stepper" aria-label="Target Sets">
                      <button type="button" class="stepper-btn" data-sets-delta="-1" data-day="${dayKey}" data-uid="${escapeHtml(item.uid)}" aria-label="Decrease sets">&minus;</button>
                      <input
                        type="number"
                        class="stepper-input"
                        min="1"
                        max="20"
                        value="${escapeHtml(item.sets)}"
                        data-sets-input="true"
                        data-day="${dayKey}"
                        data-uid="${escapeHtml(item.uid)}"
                        aria-label="Sets count"
                      />
                      <button type="button" class="stepper-btn" data-sets-delta="1" data-day="${dayKey}" data-uid="${escapeHtml(item.uid)}" aria-label="Increase sets">+</button>
                    </div>
                    <input
                      type="text"
                      class="target-input"
                      list="targetPresets"
                      value="${escapeHtml(item.target)}"
                      data-target-input="true"
                      data-day="${dayKey}"
                      data-uid="${escapeHtml(item.uid)}"
                      placeholder="Hold time / reps"
                      aria-label="Target hold time or reps"
                    />
                  </div>

                  <div class="sched-ulnar">
                    <strong>Ulnar-Nerve Mod</strong>
                    ${escapeHtml(ex.ulnarModification)}
                  </div>
                </div>
              `;
            })
            .join('');

    return `
      <div class="day-column${isMobActive ? ' mobile-active' : ''}" data-day-column="${dayKey}">
        <div class="day-header">
          <div class="day-title-group">
            <span class="day-code">${day.code}</span>
            <input
              type="text"
              class="day-name-input"
              value="${escapeHtml(day.name)}"
              data-day-name-input="${dayKey}"
              aria-label="${day.code} title"
            />
          </div>
          ${
            day.items.length > 0
              ? `<button type="button" class="btn btn-sm btn-ghost" data-clear-day="${dayKey}" title="Clear ${escapeHtml(day.name)}">Clear</button>`
              : ''
          }
        </div>

        <div class="day-balance" aria-label="${escapeHtml(day.name)} Balance Summary">
          <div class="balance-header">
            <span>ISO / ANI MIX</span>
            <strong>${bal.totalCount} EX · ${bal.totalSets} SETS</strong>
          </div>
          <div class="mix-bar" title="Isometric ${bal.isoPct}% / Animalistic ${bal.aniPct}%">
            <div class="mix-seg-iso" style="width:${bal.pureIsoPct}%"></div>
            <div class="mix-seg-hyb" style="width:${bal.hybridPct}%"></div>
            <div class="mix-seg-ani" style="width:${bal.pureAniPct}%"></div>
          </div>
          <div class="mix-legend">
            <span class="legend-item"><span class="legend-dot" style="background:var(--cyan)"></span>ISO ${bal.isoPct}%</span>
            ${bal.hybrid > 0 ? `<span class="legend-item"><span class="legend-dot" style="background:var(--hybrid)"></span>HYB ${bal.hybrid}</span>` : ''}
            <span class="legend-item"><span class="legend-dot" style="background:var(--teal)"></span>ANI ${bal.aniPct}%</span>
          </div>

          <div class="balance-section">
            <span class="micro-label">Focus Covered</span>
            <div class="micro-tag-list">
              ${
                bal.focusAreas.length > 0
                  ? bal.focusAreas.map((f) => `<span class="micro-tag">${escapeHtml(f)}</span>`).join('')
                  : '<span class="micro-label" style="color:var(--text-dim)">None scheduled</span>'
              }
            </div>
          </div>

          <div class="balance-section">
            <span class="micro-label">Required Equipment</span>
            <div class="micro-tag-list">
              ${
                bal.equipment.length > 0
                  ? bal.equipment.map((g) => `<span class="micro-tag gear">${escapeHtml(g)}</span>`).join('')
                  : '<span class="micro-label" style="color:var(--text-dim)">—</span>'
              }
            </div>
          </div>
        </div>

        <div class="day-dropzone" data-drop-day="${dayKey}">
          ${itemsHtml}
        </div>
      </div>
    `;
  }).join('');

  // Ensure preset datalist exists once in DOM
  if (!document.getElementById('targetPresets')) {
    const dl = document.createElement('datalist');
    dl.id = 'targetPresets';
    dl.innerHTML = [
      '20s hold',
      '30s hold',
      '45s hold',
      '60s hold',
      '6–8 controlled reps',
      '10 reps / side',
      '30s flow / 8 steps',
      '45s flow'
    ]
      .map((v) => `<option value="${v}"></option>`)
      .join('');
    document.body.appendChild(dl);
  }
}

function getCompletedSetsForItem(dayKey, item) {
  const raw = state.session.completedSets?.[dayKey]?.[item.uid];
  const totalSets = Math.max(1, Number(item.sets) || 1);
  if (!Array.isArray(raw)) return [];
  return raw.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < totalSets);
}

function getDaySessionStats(dayKey) {
  const day = state.weekly[dayKey];
  let totalSets = 0;
  let doneSets = 0;
  let totalExercises = 0;
  let doneExercises = 0;

  for (const item of day.items) {
    const ex = getExerciseById(item.exerciseId);
    if (!ex) continue;
    const sets = Math.max(1, Number(item.sets) || 1);
    const done = getCompletedSetsForItem(dayKey, item).length;
    totalExercises++;
    totalSets += sets;
    doneSets += done;
    if (done >= sets) doneExercises++;
  }

  const pct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;
  return { totalSets, doneSets, totalExercises, doneExercises, pct };
}

function getActiveSessionContext() {
  const dayKey = state.session.selectedDay || 'day1';
  const day = state.weekly[dayKey];
  const validItems = day.items.filter((item) => Boolean(getExerciseById(item.exerciseId)));

  if (validItems.length === 0) {
    return { dayKey, validItems, activeIdx: -1, activeItem: null, activeEx: null };
  }

  let activeIdx = validItems.findIndex((i) => i.uid === state.timer.activeUid);
  if (activeIdx === -1) {
    // Auto-select first incomplete exercise, else first exercise
    activeIdx = validItems.findIndex((item) => {
      const sets = Math.max(1, Number(item.sets) || 1);
      return getCompletedSetsForItem(dayKey, item).length < sets;
    });
    if (activeIdx === -1) activeIdx = 0;
    state.timer.activeUid = validItems[activeIdx].uid;
  }

  const activeItem = validItems[activeIdx];
  const activeEx = getExerciseById(activeItem.exerciseId);
  const totalSets = Math.max(1, Number(activeItem.sets) || 1);
  const completed = getCompletedSetsForItem(dayKey, activeItem);

  // Next uncompleted set index (0-based), or null if all sets of this exercise are done
  let nextSetIdx = null;
  for (let s = 0; s < totalSets; s++) {
    if (!completed.includes(s)) {
      nextSetIdx = s;
      break;
    }
  }

  const parsedHoldSec = parseHoldSecondsFromTarget(activeItem.target);
  const isRepBased = parsedHoldSec === null && state.timer.holdOverrideSec === null;
  const effectiveHoldSec = state.timer.holdOverrideSec ?? parsedHoldSec ?? 30;

  // Find next incomplete exercise after activeIdx (or anywhere else)
  let nextItem = null;
  for (let offset = 1; offset < validItems.length; offset++) {
    const cand = validItems[(activeIdx + offset) % validItems.length];
    const cSets = Math.max(1, Number(cand.sets) || 1);
    if (getCompletedSetsForItem(dayKey, cand).length < cSets) {
      nextItem = cand;
      break;
    }
  }
  const nextEx = nextItem ? getExerciseById(nextItem.exerciseId) : null;

  return {
    dayKey,
    validItems,
    activeIdx,
    activeItem,
    activeEx,
    totalSets,
    completed,
    nextSetIdx,
    parsedHoldSec,
    isRepBased,
    effectiveHoldSec,
    nextItem,
    nextEx
  };
}

function markSetCompleted(dayKey, item, setIdx) {
  if (setIdx === null || setIdx === undefined) return;
  const cur = new Set(getCompletedSetsForItem(dayKey, item));
  cur.add(setIdx);
  if (!state.session.completedSets[dayKey]) state.session.completedSets[dayKey] = {};
  state.session.completedSets[dayKey][item.uid] = Array.from(cur).sort((a, b) => a - b);
  persistAll();
}

function advanceAfterCompletedSet({ skipped = false } = {}) {
  const ctx = getActiveSessionContext();
  if (!ctx.activeItem) return;

  // Auto-mark the current uncompleted set done
  if (ctx.nextSetIdx !== null) {
    markSetCompleted(ctx.dayKey, ctx.activeItem, ctx.nextSetIdx);
  }

  // Re-evaluate after marking set done
  const after = getActiveSessionContext();
  if (after.nextSetIdx !== null) {
    // More sets remain on this same exercise -> Set Rest
    if (!skipped) beeper.beep('holdComplete');
    renderSessionTab();
    chronometer.loadPhase('set_rest', state.session.setRestSec, true);
    showToast(`Set complete! Rest ${state.session.setRestSec}s.`);
  } else if (after.nextItem) {
    // Exercise finished, another incomplete exercise remains -> advance pointer & start Exercise Rest
    if (!skipped) beeper.beep('holdComplete');
    state.timer.activeUid = after.nextItem.uid;
    state.timer.holdOverrideSec = null;
    renderSessionTab();
    chronometer.loadPhase('exercise_rest', state.session.exerciseRestSec, true);
    const mins = Math.round(state.session.exerciseRestSec / 60);
    showToast(`Exercise complete! Rest ${mins}m before ${after.nextEx?.exercise || 'next move'}.`);
  } else {
    // Entire workout finished!
    if (!skipped) beeper.beep('sessionComplete');
    renderSessionTab();
    chronometer.loadPhase('complete', 0, false);
    showToast('Session complete! All sets finished.');
  }
}

function handleTimerPhaseComplete(finishedPhase, { skipped = false } = {}) {
  if (finishedPhase === 'prep') {
    const ctx = getActiveSessionContext();
    if (!skipped) beeper.beep('go');
    if (ctx.activeItem && ctx.isRepBased) {
      chronometer.loadPhase('rep_wait', 0, false);
    } else {
      chronometer.loadPhase('hold', ctx.effectiveHoldSec || 30, true);
    }
    return;
  }

  if (finishedPhase === 'hold') {
    advanceAfterCompletedSet({ skipped });
    return;
  }

  if (finishedPhase === 'set_rest' || finishedPhase === 'exercise_rest') {
    const ctx = getActiveSessionContext();
    if (!skipped) beeper.beep('go');
    if (!ctx.activeItem) {
      chronometer.loadPhase('idle', 30, false);
      return;
    }
    if (ctx.isRepBased) {
      chronometer.loadPhase('rep_wait', 0, false);
      showToast(`Perform ${ctx.activeItem.target}, then tap Finish Set.`);
    } else {
      chronometer.loadPhase('hold', ctx.effectiveHoldSec, true);
    }
  }
}

function syncIdleTimerToActiveExercise() {
  const ctx = getActiveSessionContext();
  if (chronometer.phase === 'idle' || chronometer.phase === 'rep_wait') {
    if (!ctx.activeItem) {
      chronometer.loadPhase('idle', 30, false);
    } else if (ctx.isRepBased) {
      chronometer.loadPhase('rep_wait', 0, false);
    } else {
      chronometer.loadPhase('idle', ctx.effectiveHoldSec, false);
    }
  } else {
    chronometer.emitTick();
  }
}

function renderChronoSnapshot(snap) {
  const ctx = getActiveSessionContext();

  // Active exercise banner
  if (ctx.activeItem && ctx.activeEx) {
    const displaySetNum = ctx.nextSetIdx !== null ? ctx.nextSetIdx + 1 : ctx.totalSets;
    el.timerActiveTitle.textContent = `${String(ctx.activeIdx + 1).padStart(2, '0')} // ${ctx.activeEx.exercise}`;
    el.timerActiveSub.textContent = `SET ${displaySetNum} OF ${ctx.totalSets} · ${ctx.activeItem.target}`;
  } else {
    el.timerActiveTitle.textContent = 'No workout scheduled';
    el.timerActiveSub.textContent = 'Generate or build a day first';
  }

  // Hold time override pill
  el.timerHoldVal.textContent = ctx.isRepBased ? 'REPS' : `${ctx.effectiveHoldSec || 30}s`;

  // Elapsed session clock
  el.chronoElapsedDisplay.textContent = `SESSION ${snap.sessionElapsedText}`;

  // Phase styling classes
  el.chronoCard.classList.remove(
    'running',
    'preroll',
    'phase-prep',
    'phase-hold',
    'phase-set_rest',
    'phase-exercise_rest',
    'phase-complete'
  );
  if (snap.running) el.chronoCard.classList.add('running');
  if (snap.inWarning) el.chronoCard.classList.add('preroll');
  if (snap.phase && snap.phase !== 'idle') el.chronoCard.classList.add(`phase-${snap.phase}`);

  // Dial readout & ring progress
  if (snap.phase === 'rep_wait') {
    el.chronoTimeDisplay.textContent = 'REPS';
    el.chronoRingProgress.style.strokeDashoffset = '0';
    el.chronoStatusBadge.textContent = 'REP MODE';
    el.chronoSubAlert.textContent = ctx.activeItem ? ctx.activeItem.target.toUpperCase() : 'PERFORM REPS';
  } else if (snap.phase === 'complete') {
    el.chronoTimeDisplay.textContent = 'DONE';
    el.chronoRingProgress.style.strokeDashoffset = '0';
    el.chronoStatusBadge.textContent = 'COMPLETE';
    el.chronoSubAlert.textContent = 'ALL SETS FINISHED';
  } else {
    el.chronoTimeDisplay.textContent = snap.remainingText;
    // Countdown ring depletes as phase progresses
    const offset = CHRONO_RING_CIRCUMFERENCE * snap.progress;
    el.chronoRingProgress.style.strokeDashoffset = offset.toFixed(2);

    const badgeMap = {
      idle: 'STANDBY',
      prep: 'GET READY',
      hold: snap.running ? 'HOLD' : 'PAUSED',
      set_rest: snap.running ? 'SET REST' : 'REST PAUSED',
      exercise_rest: snap.running ? 'EX. REST' : 'REST PAUSED'
    };
    el.chronoStatusBadge.textContent = badgeMap[snap.phase] || 'STANDBY';

    if (snap.inWarning) {
      el.chronoSubAlert.textContent = `FINISHING IN ${snap.wholeRemainingSec}s`;
    } else if (snap.phase === 'prep') {
      el.chronoSubAlert.textContent = 'GET INTO POSITION';
    } else if (snap.phase === 'hold') {
      el.chronoSubAlert.textContent = 'MAINTAIN TENSION';
    } else if (snap.phase === 'set_rest') {
      el.chronoSubAlert.textContent = 'RECOVER FOR NEXT SET';
    } else if (snap.phase === 'exercise_rest') {
      el.chronoSubAlert.textContent = 'PREPARE NEXT STATION';
    } else {
      el.chronoSubAlert.textContent = `HOLD TARGET: ${snap.phaseDurationSec}s`;
    }
  }

  // Rep Finish button visibility
  const showRepBtn = Boolean(ctx.activeItem) && snap.phase === 'rep_wait';
  el.btnRepFinishSet.hidden = !showRepBtn;

  // Next Up Preview box during Exercise Rest
  if (snap.phase === 'exercise_rest' && ctx.activeEx) {
    el.timerNextUpBox.hidden = false;
    el.timerNextUpBox.innerHTML = `
      <span class="micro-label" style="color:#d6c8ff;">NEXT UP // SET UP EQUIPMENT</span>
      <div class="timer-nextup-title">${escapeHtml(ctx.activeEx.exercise)}</div>
      <div class="mono" style="font-size:10.5px; color:var(--text-secondary);">GEAR: ${escapeHtml(ctx.activeEx.gearOptions)}</div>
      <div style="font-size:11.5px; color:#f4dec8; margin-top:2px;"><strong style="color:var(--amber-soft); font-family:var(--font-mono); font-size:9.5px;">ULNAR MOD:</strong> ${escapeHtml(ctx.activeEx.ulnarModification)}</div>
    `;
  } else {
    el.timerNextUpBox.hidden = true;
  }

  // Control enable/disable states
  const canStart = Boolean(ctx.activeItem) && !snap.running && snap.phase !== 'rep_wait';
  el.btnChronoStart.disabled = !canStart;
  el.btnChronoStop.disabled = !snap.running;
  el.btnChronoSkip.disabled = snap.phase === 'idle' || snap.phase === 'complete' || snap.phase === 'rep_wait';
}

function renderChronoAudioState() {
  beeper.setMuted(state.session.muted);
  el.btnChronoMute.textContent = state.session.muted ? 'Beep: MUTED' : 'Beep: ON';
  el.btnChronoMute.setAttribute('aria-pressed', String(state.session.muted));
  el.btnChronoMute.classList.toggle('btn-amber', state.session.muted);

  el.btnPrepToggle.textContent = state.session.prepEnabled ? 'Prep 5s: ON' : 'Prep 5s: OFF';
  el.btnPrepToggle.setAttribute('aria-pressed', String(state.session.prepEnabled));
  el.btnPrepToggle.classList.toggle('btn-primary', state.session.prepEnabled);

  el.setRestGroup.querySelectorAll('[data-set-rest]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.setRest) === state.session.setRestSec);
  });
  el.exRestGroup.querySelectorAll('[data-ex-rest]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.exRest) === state.session.exerciseRestSec);
  });
}

function renderSessionTab() {
  const activeDayKey = state.session.selectedDay || 'day1';
  const activeDay = state.weekly[activeDayKey];
  const activeStats = getDaySessionStats(activeDayKey);
  const activeBal = computeDayBalance(activeDay);

  // 1. Day Selector Buttons (current week)
  el.sessionDaySelector.innerHTML = DAY_KEYS.map((dk) => {
    const day = state.weekly[dk];
    const stats = getDaySessionStats(dk);
    const isActive = dk === activeDayKey;
    const isComplete = stats.totalSets > 0 && stats.doneSets >= stats.totalSets;
    return `
      <button
        type="button"
        class="session-day-btn${isActive ? ' active' : ''}"
        data-session-day="${dk}"
        role="tab"
        aria-selected="${isActive}"
      >
        <div class="session-day-btn-info">
          <span class="micro-label">${day.code}</span>
          <span class="session-day-btn-title">${escapeHtml(day.name)}</span>
          <span class="session-day-btn-meta">${stats.totalExercises} EX · ${stats.totalSets} SETS</span>
        </div>
        <span class="session-day-btn-stat${isComplete ? ' complete' : ''}">
          ${stats.totalSets > 0 ? `${stats.doneSets}/${stats.totalSets}` : 'EMPTY'}
        </span>
      </button>
    `;
  }).join('');

  // 2. Session Progress Header & Bar
  el.sessionProgressChip.textContent = `${activeStats.doneSets} / ${activeStats.totalSets} SETS`;
  el.sessionSelectedDayLabel.textContent = `${activeDay.code} // ${activeDay.name.toUpperCase()} — ${activeStats.doneExercises}/${activeStats.totalExercises} EXERCISES DONE`;
  el.sessionPctLabel.textContent = `${activeStats.pct}% COMPLETE`;
  el.sessionProgressFill.style.width = `${activeStats.pct}%`;

  // 3. Selected Workout Brief (Gear & ISO/ANI Balance)
  el.sessionBriefCard.innerHTML = `
    <div class="balance-header">
      <span>WORKOUT TELEMETRY</span>
      <strong>ISO ${activeBal.isoPct}% · ANI ${activeBal.aniPct}%</strong>
    </div>
    <div class="mix-bar">
      <div class="mix-seg-iso" style="width:${activeBal.pureIsoPct}%"></div>
      <div class="mix-seg-hyb" style="width:${activeBal.hybridPct}%"></div>
      <div class="mix-seg-ani" style="width:${activeBal.pureAniPct}%"></div>
    </div>
    <div class="balance-section">
      <span class="micro-label">Required Equipment</span>
      <div class="micro-tag-list">
        ${
          activeBal.equipment.length > 0
            ? activeBal.equipment.map((g) => `<span class="micro-tag gear">${escapeHtml(g)}</span>`).join('')
            : '<span class="micro-label" style="color:var(--text-dim)">No equipment scheduled</span>'
        }
      </div>
    </div>
  `;

  // 4. Exercise Progression Cards
  const validItems = activeDay.items.filter((item) => Boolean(getExerciseById(item.exerciseId)));
  if (validItems.length === 0) {
    el.sessionExerciseList.innerHTML = `
      <div class="empty-state">
        <span class="micro-label">${activeDay.code} // NO WORKOUT SCHEDULED</span>
        <p>${escapeHtml(activeDay.name)} has no exercises yet. Build your week in the 3-Day Builder or load the Beginner starter plan.</p>
        <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center;">
          <button type="button" class="btn btn-primary" data-session-action="starter">Generate Weekly Plan</button>
          <button type="button" class="btn" data-session-action="builder">Open 3-Day Builder</button>
        </div>
      </div>
    `;
    return;
  }

  const activeCtx = getActiveSessionContext();

  el.sessionExerciseList.innerHTML = validItems
    .map((item, idx) => {
      const ex = getExerciseById(item.exerciseId);
      const cls = classifyType(ex.type);
      const totalSets = Math.max(1, Number(item.sets) || 1);
      const completed = getCompletedSetsForItem(activeDayKey, item);
      const allDone = completed.length >= totalSets;
      const isFocused = activeCtx.activeItem?.uid === item.uid;

      const setButtons = Array.from({ length: totalSets }, (_, sIdx) => {
        const isDone = completed.includes(sIdx);
        return `
          <button
            type="button"
            class="set-pill${isDone ? ' done' : ''}"
            data-toggle-set="${sIdx}"
            data-day="${activeDayKey}"
            data-uid="${escapeHtml(item.uid)}"
            aria-pressed="${isDone}"
          >${isDone ? '&#10003; ' : ''}SET ${sIdx + 1}</button>
        `;
      }).join('');

      return `
        <article class="session-ex-card${allDone ? ' completed' : ''}${isFocused ? ' active-focus' : ''}" role="listitem" data-session-uid="${escapeHtml(item.uid)}">
          <div class="session-ex-head">
            <div style="min-width:0;">
              <div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
                <span class="session-ex-num">${String(idx + 1).padStart(2, '0')}</span>
                <h3 class="card-title">${escapeHtml(ex.exercise)}</h3>
              </div>
              <div class="card-badges" style="margin-top:5px;">
                <span class="badge badge-tier-${escapeHtml(ex.tier)}">${escapeHtml(ex.tier)}</span>
                <span class="badge badge-type-${cls.kind}">${escapeHtml(ex.type)}</span>
                <span class="tier-desc-inline">// ${escapeHtml(ex.gearOptions)}</span>
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn btn-sm ${isFocused ? 'btn-primary' : 'btn-ghost'}" data-focus-timer-uid="${escapeHtml(item.uid)}">${isFocused ? 'Timer Active' : 'Load Timer'}</button>
              <div class="session-prescription-pill">${totalSets} SETS &times; ${escapeHtml(item.target)}</div>
            </div>
          </div>

          <div class="ulnar-box" aria-label="Ulnar-Nerve Modification">
            <div class="ulnar-label">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                <path d="M12 2L3 7v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-9-5z"></path>
                <line x1="12" y1="8" x2="12" y2="13"></line>
                <circle cx="12" cy="16.5" r="0.8" fill="currentColor"></circle>
              </svg>
              <span>Ulnar-Nerve Modification</span>
            </div>
            <div class="ulnar-text">${escapeHtml(ex.ulnarModification)}</div>
          </div>

          <div class="set-pills-row">
            <div class="set-pills-group" role="group" aria-label="Completed sets for ${escapeHtml(ex.exercise)}">
              ${setButtons}
            </div>
            <button
              type="button"
              class="btn btn-sm ${allDone ? 'btn-ghost' : 'btn-primary'}"
              data-toggle-all-sets="true"
              data-day="${activeDayKey}"
              data-uid="${escapeHtml(item.uid)}"
            >${allDone ? 'Undo All' : 'Complete All'}</button>
          </div>
        </article>
      `;
    })
    .join('');

  syncIdleTimerToActiveExercise();
}

function applyLayoutState() {
  el.workspace.classList.remove('mode-bank', 'mode-weekly', 'mode-session');
  if (state.ui.layoutMode === 'bank') el.workspace.classList.add('mode-bank');
  if (state.ui.layoutMode === 'weekly') el.workspace.classList.add('mode-weekly');
  if (state.ui.layoutMode === 'session') el.workspace.classList.add('mode-session');

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.layoutMode === state.ui.layoutMode);
  });

  el.workspace.dataset.mobileTab = state.ui.mobileTab;
  document.querySelectorAll('.mobile-nav-btn[data-mobile-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mobileNav === state.ui.mobileTab);
  });

  document.querySelectorAll('.mobile-day-tab').forEach((btn) => {
    const active = btn.dataset.mobileDay === state.ui.mobileDay;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

function renderAll() {
  applyLayoutState();
  renderProgressionBar();
  renderFilterChips();
  renderSealedBanner();
  renderBankList();
  renderWeeklyBoard();
  renderChronoAudioState();
  renderSessionTab();
}

// ============================================================================
// Mutations & Business Logic
// ============================================================================
function toggleTierUnlock(tier) {
  state.unlockedTiers[tier] = !state.unlockedTiers[tier];
  if (!state.unlockedTiers[tier]) {
    state.filters.tiers.delete(tier);
  }
  persistAll();
  renderAll();
  showToast(
    state.unlockedTiers[tier] ? `${tier} tier unlocked.` : `${tier} tier sealed.`,
    state.unlockedTiers[tier] ? 'cyan' : 'amber'
  );
}

function unlockTier(tier) {
  if (!state.unlockedTiers[tier]) {
    state.unlockedTiers[tier] = true;
    persistAll();
    renderAll();
    showToast(`${tier} tier unlocked.`);
  }
}

function addExerciseToDay(dayKey, exerciseId, insertIdx = null) {
  const ex = getExerciseById(exerciseId);
  if (!ex || !state.weekly[dayKey]) return;

  const entry = {
    uid: `sched-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    exerciseId: ex.id,
    sets: 3,
    target: defaultTargetForExercise(ex)
  };

  if (insertIdx !== null && insertIdx >= 0 && insertIdx <= state.weekly[dayKey].items.length) {
    state.weekly[dayKey].items.splice(insertIdx, 0, entry);
  } else {
    state.weekly[dayKey].items.push(entry);
  }

  persistAll();
  renderBankList();
  renderWeeklyBoard();
  renderSessionTab();
  showToast(`Added "${ex.exercise}" to ${state.weekly[dayKey].name}.`);
}

function moveScheduledItem(fromDay, uid, toDay, toIndex = null) {
  const srcList = state.weekly[fromDay]?.items;
  if (!srcList) return;
  const idx = srcList.findIndex((i) => i.uid === uid);
  if (idx === -1) return;

  const [item] = srcList.splice(idx, 1);
  const destList = state.weekly[toDay].items;
  if (toIndex !== null && toIndex >= 0 && toIndex <= destList.length) {
    destList.splice(toIndex, 0, item);
  } else {
    destList.push(item);
  }
  persistAll();
  renderBankList();
  renderWeeklyBoard();
  renderSessionTab();
}

function removeScheduledItem(dayKey, uid) {
  const list = state.weekly[dayKey]?.items;
  if (!list) return;
  state.weekly[dayKey].items = list.filter((i) => i.uid !== uid);
  if (state.session.completedSets?.[dayKey]) {
    delete state.session.completedSets[dayKey][uid];
  }
  persistAll();
  renderBankList();
  renderWeeklyBoard();
  renderSessionTab();
}

function updateScheduledItem(dayKey, uid, patch) {
  const item = state.weekly[dayKey]?.items.find((i) => i.uid === uid);
  if (!item) return;
  Object.assign(item, patch);
  persistAll();
  renderWeeklyBoard();
  renderSessionTab();
}

function getOrderedGearList() {
  const preferredGear = ['None', 'Mat', 'Push-up Handles', 'Yoga Blocks', 'Kettlebell', 'Resistance Bar'];
  const discoveredGear = new Set();
  state.bank.forEach((ex) => parseGearTags(ex.gearOptions).forEach((g) => discoveredGear.add(g)));
  return [
    ...preferredGear.filter((g) => discoveredGear.has(g)),
    ...Array.from(discoveredGear).filter((g) => !preferredGear.includes(g)).sort()
  ];
}

function renderGeneratorModal() {
  // Sync Focus radio
  const focusRadio = el.genFocusOptions.querySelector(`input[value="${state.generator.focusMode}"]`);
  if (focusRadio) focusRadio.checked = true;

  // Sync Per-Day buttons
  el.genPerDayGroup.querySelectorAll('[data-gen-perday]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.genPerday) === state.generator.perDay);
  });

  // Sync Mix buttons
  el.genMixGroup.querySelectorAll('[data-gen-mix]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.genMix === state.generator.mixBias);
  });

  el.genAutoScale.checked = Boolean(state.generator.autoScaleByTier);

  // Render Gear chips
  const gearList = getOrderedGearList();
  el.genGearChips.innerHTML = gearList
    .map((gear) => {
      const active = state.generator.selectedGear.has(gear);
      return `<button type="button" class="filter-chip${active ? ' active' : ''}" data-gen-gear="${escapeHtml(gear)}">${escapeHtml(gear)}</button>`;
    })
    .join('');

  // Live pool telemetry
  const pool = getEligiblePool(state.bank, state.unlockedTiers, state.generator.selectedGear);
  const focusPool = pool.filter((ex) => matchesFocusMode(ex, state.generator.focusMode));
  const unlockedNames = TIER_ORDER.filter((t) => state.unlockedTiers[t]).join(', ') || 'None';
  const focusLabel = FOCUS_MODES[state.generator.focusMode]?.label || 'Full Body';

  if (pool.length === 0) {
    el.genTelemetryBox.className = 'gen-telemetry-box warn';
    el.genTelemetryBox.textContent = `0 UNLOCKED EXERCISES MATCH CURRENT TIERS (${unlockedNames}) & EQUIPMENT. Unlock a tier or click "All Gear".`;
    el.btnRunGenerator.disabled = true;
  } else {
    const actualPerDay = Math.min(state.generator.perDay, pool.length);
    const note =
      focusPool.length < state.generator.perDay && state.generator.focusMode !== 'full_body'
        ? ` · Will supplement with full unlocked pool to reach ${actualPerDay}/day`
        : '';
    el.genTelemetryBox.className = 'gen-telemetry-box';
    el.genTelemetryBox.textContent = `POOL: ${pool.length} UNLOCKED MOVES (${unlockedNames}) · ${focusPool.length} MATCH ${focusLabel.toUpperCase()} · OUTPUT: ${actualPerDay} MOVES/DAY${note}`;
    el.btnRunGenerator.disabled = false;
  }
}

function openGeneratorModal() {
  // Pre-sync with any active Gear filter from Bank Explorer
  state.generator.selectedGear = new Set(state.filters.gear);
  renderGeneratorModal();
  openModal(el.generatorModal);
}

function runDynamicGenerator() {
  const res = generateWeeklyPlan({
    bank: state.bank,
    unlockedTiers: state.unlockedTiers,
    focusMode: state.generator.focusMode,
    perDay: state.generator.perDay,
    mixBias: state.generator.mixBias,
    autoScaleByTier: state.generator.autoScaleByTier,
    selectedGear: state.generator.selectedGear
  });

  if (!res.ok) {
    showToast(res.reason || 'Unable to generate plan.', 'amber');
    return;
  }

  DAY_KEYS.forEach((dk) => {
    state.weekly[dk].items = res.days[dk];
    state.session.completedSets[dk] = {};
  });

  persistAll();
  closeModal(el.generatorModal);
  renderAll();
  const focusLabel = FOCUS_MODES[state.generator.focusMode]?.label || 'Full Body';
  showToast(`Generated ${focusLabel} week (${res.perDayActual} moves/day).`);
}

// ============================================================================
// Modals & CRUD
// ============================================================================
function openModal(modalEl) {
  modalEl.classList.add('open');
}

function closeModal(modalEl) {
  modalEl.classList.remove('open');
}

function openExerciseModal(exercise = null) {
  if (exercise) {
    el.exerciseModalTitle.textContent = 'Edit Exercise';
    el.exId.value = exercise.id;
    el.exName.value = exercise.exercise;
    el.exTier.value = exercise.tier;
    el.exType.value = exercise.type;
    el.exTierDesc.value = exercise.tierDescription;
    el.exFocus.value = exercise.primaryFocus;
    el.exGear.value = exercise.gearOptions;
    el.exUlnar.value = exercise.ulnarModification;
  } else {
    el.exerciseModalTitle.textContent = 'Add New Exercise';
    el.exId.value = '';
    el.exName.value = '';
    el.exTier.value = 'Beginner';
    el.exType.value = 'Isometric';
    el.exTierDesc.value = DEFAULT_TIER_DESCRIPTIONS.Beginner;
    el.exFocus.value = '';
    el.exGear.value = 'Mat';
    el.exUlnar.value = '';
  }
  openModal(el.exerciseModal);
  el.exName.focus();
}

function handleSaveExercise(e) {
  e.preventDefault();
  const id = el.exId.value.trim();
  const tier = el.exTier.value;
  const record = {
    id: id || makeExerciseId(el.exName.value, Date.now() % 10000),
    tier,
    tierDescription: el.exTierDesc.value.trim() || DEFAULT_TIER_DESCRIPTIONS[tier] || '',
    exercise: el.exName.value.trim(),
    type: el.exType.value,
    primaryFocus: el.exFocus.value.trim(),
    gearOptions: el.exGear.value.trim() || 'None',
    ulnarModification: el.exUlnar.value.trim()
  };

  if (!record.exercise || !record.primaryFocus || !record.ulnarModification) {
    showToast('Please complete all required fields.', 'amber');
    return;
  }

  if (id) {
    const idx = state.bank.findIndex((ex) => ex.id === id);
    if (idx !== -1) state.bank[idx] = record;
    showToast(`Updated "${record.exercise}".`);
  } else {
    state.bank.unshift(record);
    if (!state.unlockedTiers[record.tier]) {
      state.unlockedTiers[record.tier] = true;
    }
    showToast(`Added "${record.exercise}" to ${record.tier} bank.`);
  }

  persistAll();
  closeModal(el.exerciseModal);
  renderAll();
}

function deleteExercise(id) {
  const ex = getExerciseById(id);
  if (!ex) return;

  state.bank = state.bank.filter((item) => item.id !== id);
  // Remove orphaned references from weekly schedule
  DAY_KEYS.forEach((dk) => {
    state.weekly[dk].items = state.weekly[dk].items.filter((i) => i.exerciseId !== id);
  });
  state.armedDeleteId = null;
  persistAll();
  renderAll();
  showToast(`Deleted "${ex.exercise}".`, 'amber');
}

function exportCsv() {
  const csvContent = serializeExercisesToCsv(state.bank);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'isometric_animalistic_exercise_bank_export.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Exported ${state.bank.length} exercises to CSV.`);
}

async function handleCsvFileSelected(file) {
  state.pendingImport = null;
  el.btnConfirmImport.disabled = true;
  if (!file) {
    el.importPreview.textContent = '';
    return;
  }

  try {
    const text = await file.text();
    const parsed = parseExercisesFromCsv(text);
    state.pendingImport = parsed;
    const b = parsed.filter((x) => x.tier === 'Beginner').length;
    const i = parsed.filter((x) => x.tier === 'Intermediate').length;
    const c = parsed.filter((x) => x.tier === 'Complex').length;
    el.importPreview.style.color = 'var(--cyan-bright)';
    el.importPreview.textContent = `READY: ${parsed.length} rows parsed (Beginner: ${b}, Intermediate: ${i}, Complex: ${c})`;
    el.btnConfirmImport.disabled = false;
  } catch (err) {
    el.importPreview.style.color = 'var(--danger)';
    el.importPreview.textContent = `ERROR: ${err.message}`;
  }
}

function confirmCsvImport() {
  if (!state.pendingImport) return;
  const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'replace';

  if (mode === 'replace') {
    state.bank = state.pendingImport;
    // Prune weekly items whose IDs no longer exist (re-match by name if possible)
    DAY_KEYS.forEach((dk) => {
      state.weekly[dk].items = state.weekly[dk].items.filter((item) => Boolean(getExerciseById(item.exerciseId)));
    });
    showToast(`Replaced bank with ${state.bank.length} exercises from CSV.`);
  } else {
    let updated = 0;
    let added = 0;
    for (const incoming of state.pendingImport) {
      const existing = state.bank.find(
        (ex) => ex.exercise.toLowerCase() === incoming.exercise.toLowerCase()
      );
      if (existing) {
        Object.assign(existing, { ...incoming, id: existing.id });
        updated++;
      } else {
        state.bank.push({
          ...incoming,
          id: makeExerciseId(incoming.exercise, Date.now() + added)
        });
        added++;
      }
    }
    showToast(`CSV merged: ${added} added, ${updated} updated.`);
  }

  state.pendingImport = null;
  el.csvFileInput.value = '';
  el.importPreview.textContent = '';
  el.btnConfirmImport.disabled = true;
  persistAll();
  closeModal(el.importModal);
  renderAll();
}

async function loadInitialCsvBank() {
  try {
    const res = await fetch('./isometric_animalistic_exercise_bank.csv', { cache: 'no-cache' });
    if (res.ok) {
      const text = await res.text();
      return parseExercisesFromCsv(text);
    }
  } catch {
    // Fallback to embedded seed CSV
  }
  return parseExercisesFromCsv(SEED_CSV_TEXT);
}

// ============================================================================
// Event Wiring
// ============================================================================
function wireEvents() {
  // Layout Mode Switcher
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ui.layoutMode = btn.dataset.layoutMode;
      saveUiPrefs(state.ui);
      applyLayoutState();
    });
  });

  // Mobile Bottom Nav
  document.querySelectorAll('.mobile-nav-btn[data-mobile-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ui.mobileTab = btn.dataset.mobileNav;
      saveUiPrefs(state.ui);
      applyLayoutState();
    });
  });

  el.mobNavSystem.addEventListener('click', () => openModal(el.systemModal));

  // Mobile Day Switcher
  el.mobileDayTabs.addEventListener('click', (e) => {
    const tab = e.target.closest('.mobile-day-tab');
    if (!tab) return;
    state.ui.mobileDay = tab.dataset.mobileDay;
    saveUiPrefs(state.ui);
    applyLayoutState();
    renderWeeklyBoard();
  });

  // Progression Control Tier Toggles
  el.tierSwitches.addEventListener('click', (e) => {
    const btn = e.target.closest('.tier-toggle');
    if (!btn) return;
    toggleTierUnlock(btn.dataset.tier);
  });

  // Quick unlock buttons inside Sealed Banner or Empty State
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-quick-unlock]');
    if (!btn) return;
    unlockTier(btn.dataset.quickUnlock);
  });

  // Search Input
  el.searchInput.addEventListener('input', (e) => {
    state.filters.search = e.target.value;
    el.btnClearSearch.hidden = state.filters.search.length === 0;
    renderBankList();
  });

  el.btnClearSearch.addEventListener('click', () => {
    state.filters.search = '';
    el.searchInput.value = '';
    el.btnClearSearch.hidden = true;
    renderBankList();
  });

  // Reset Filters
  const resetFilters = () => {
    state.filters.search = '';
    el.searchInput.value = '';
    state.filters.tiers.clear();
    state.filters.types.clear();
    state.filters.gear.clear();
    state.filters.focus.clear();
    renderFilterChips();
    renderBankList();
  };
  el.btnResetFilters.addEventListener('click', resetFilters);
  el.bankList.addEventListener('click', (e) => {
    if (e.target.closest('#btnEmptyResetFilters')) resetFilters();
  });

  // Multi-Filter Chips
  [el.filterTierChips, el.filterTypeChips, el.filterGearChips, el.filterFocusChips].forEach((container) => {
    container.addEventListener('click', (e) => {
      const chip = e.target.closest('.filter-chip');
      if (!chip || chip.disabled) return;
      const kind = chip.dataset.filterKind;
      const val = chip.dataset.filterVal;
      const set = state.filters[kind];
      if (!set) return;
      if (set.has(val)) set.delete(val);
      else set.add(val);
      renderFilterChips();
      renderBankList();
    });
  });

  // Exercise Bank Card Clicks (Quick Add, Edit, Armed Delete)
  el.bankList.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-add-to-day]');
    if (addBtn) {
      addExerciseToDay(addBtn.dataset.addToDay, addBtn.dataset.exId);
      return;
    }

    const editBtn = e.target.closest('[data-edit-ex]');
    if (editBtn) {
      const ex = getExerciseById(editBtn.dataset.editEx);
      if (ex) openExerciseModal(ex);
      return;
    }

    const delBtn = e.target.closest('[data-delete-ex]');
    if (delBtn) {
      const id = delBtn.dataset.deleteEx;
      if (state.armedDeleteId === id) {
        deleteExercise(id);
      } else {
        state.armedDeleteId = id;
        renderBankList();
        setTimeout(() => {
          if (state.armedDeleteId === id) {
            state.armedDeleteId = null;
            renderBankList();
          }
        }, 4000);
      }
    }
  });

  // Drag & Drop from Bank Cards
  el.bankList.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.exercise-card');
    if (!card) return;
    const exerciseId = card.dataset.exerciseId;
    state.dragPayload = { source: 'bank', exerciseId };
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('text/plain', JSON.stringify(state.dragPayload));
    card.classList.add('dragging');
  });

  el.bankList.addEventListener('dragend', (e) => {
    const card = e.target.closest('.exercise-card');
    if (card) card.classList.remove('dragging');
    state.dragPayload = null;
    document.querySelectorAll('.day-column.drag-over').forEach((c) => c.classList.remove('drag-over'));
  });

  // Drag & Drop inside Weekly Board (move between days or reorder)
  el.weeklyBoard.addEventListener('dragstart', (e) => {
    const item = e.target.closest('.scheduled-item');
    if (!item) return;
    state.dragPayload = {
      source: 'schedule',
      uid: item.dataset.schedUid,
      fromDay: item.dataset.schedDay
    };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', JSON.stringify(state.dragPayload));
    item.classList.add('dragging');
  });

  el.weeklyBoard.addEventListener('dragend', (e) => {
    const item = e.target.closest('.scheduled-item');
    if (item) item.classList.remove('dragging');
    state.dragPayload = null;
    document.querySelectorAll('.day-column.drag-over').forEach((c) => c.classList.remove('drag-over'));
  });

  el.weeklyBoard.addEventListener('dragover', (e) => {
    const col = e.target.closest('.day-column');
    if (!col) return;
    e.preventDefault();
    document.querySelectorAll('.day-column.drag-over').forEach((c) => {
      if (c !== col) c.classList.remove('drag-over');
    });
    col.classList.add('drag-over');
  });

  el.weeklyBoard.addEventListener('dragleave', (e) => {
    const col = e.target.closest('.day-column');
    if (col && !col.contains(e.relatedTarget)) {
      col.classList.remove('drag-over');
    }
  });

  el.weeklyBoard.addEventListener('drop', (e) => {
    const col = e.target.closest('.day-column');
    if (!col) return;
    e.preventDefault();
    col.classList.remove('drag-over');

    let payload = state.dragPayload;
    if (!payload) {
      try {
        payload = JSON.parse(e.dataTransfer.getData('text/plain'));
      } catch {
        return;
      }
    }
    if (!payload) return;

    const targetDay = col.dataset.dayColumn;
    const targetItemEl = e.target.closest('.scheduled-item');
    const insertIdx = targetItemEl ? Number(targetItemEl.dataset.schedIdx) : null;

    if (payload.source === 'bank' && payload.exerciseId) {
      addExerciseToDay(targetDay, payload.exerciseId, insertIdx);
    } else if (payload.source === 'schedule' && payload.uid && payload.fromDay) {
      moveScheduledItem(payload.fromDay, payload.uid, targetDay, insertIdx);
    }
  });

  // Weekly Board Controls (Reorder, Remove, Sets Stepper, Clear Day)
  el.weeklyBoard.addEventListener('click', (e) => {
    const clearDayBtn = e.target.closest('[data-clear-day]');
    if (clearDayBtn) {
      const dk = clearDayBtn.dataset.clearDay;
      state.weekly[dk].items = [];
      state.session.completedSets[dk] = {};
      persistAll();
      renderBankList();
      renderWeeklyBoard();
      renderSessionTab();
      showToast(`Cleared ${state.weekly[dk].name}.`, 'amber');
      return;
    }

    const rmBtn = e.target.closest('[data-remove-item]');
    if (rmBtn) {
      removeScheduledItem(rmBtn.dataset.day, rmBtn.dataset.uid);
      return;
    }

    const moveBtn = e.target.closest('[data-move-item]');
    if (moveBtn) {
      const dk = moveBtn.dataset.day;
      const uid = moveBtn.dataset.uid;
      const dir = moveBtn.dataset.moveItem;
      const list = state.weekly[dk].items;
      const idx = list.findIndex((i) => i.uid === uid);
      if (idx === -1) return;
      const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= list.length) return;
      [list[idx], list[swapIdx]] = [list[swapIdx], list[idx]];
      persistAll();
      renderWeeklyBoard();
      renderSessionTab();
      return;
    }

    const stepBtn = e.target.closest('[data-sets-delta]');
    if (stepBtn) {
      const dk = stepBtn.dataset.day;
      const uid = stepBtn.dataset.uid;
      const delta = Number(stepBtn.dataset.setsDelta);
      const item = state.weekly[dk].items.find((i) => i.uid === uid);
      if (!item) return;
      const next = Math.min(20, Math.max(1, (Number(item.sets) || 3) + delta));
      updateScheduledItem(dk, uid, { sets: next });
    }
  });

  // Weekly Inputs (Day Name, Sets numeric input, Target Hold/Reps)
  el.weeklyBoard.addEventListener('change', (e) => {
    if (e.target.matches('[data-day-name-input]')) {
      const dk = e.target.dataset.dayNameInput;
      state.weekly[dk].name = e.target.value.trim() || `Day ${dk.slice(-1)}`;
      persistAll();
      renderSessionTab();
      return;
    }

    if (e.target.matches('[data-sets-input]')) {
      const dk = e.target.dataset.day;
      const uid = e.target.dataset.uid;
      const val = Math.min(20, Math.max(1, parseInt(e.target.value, 10) || 1));
      updateScheduledItem(dk, uid, { sets: val });
      return;
    }

    if (e.target.matches('[data-target-input]')) {
      const dk = e.target.dataset.day;
      const uid = e.target.dataset.uid;
      updateScheduledItem(dk, uid, { target: e.target.value.trim() || '30s hold' });
    }
  });

  // Top Bar Actions
  el.btnAddExercise.addEventListener('click', () => openExerciseModal(null));
  el.btnImportCsv.addEventListener('click', () => openModal(el.importModal));
  el.btnExportCsv.addEventListener('click', exportCsv);
  el.btnSystemModal.addEventListener('click', () => openModal(el.systemModal));
  el.btnStarterPlan.addEventListener('click', openGeneratorModal);

  // Dynamic Generator Modal Controls
  el.genFocusOptions.addEventListener('change', (e) => {
    if (e.target.name === 'genFocus') {
      state.generator.focusMode = e.target.value;
      renderGeneratorModal();
    }
  });

  el.genPerDayGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-gen-perday]');
    if (!btn) return;
    state.generator.perDay = Number(btn.dataset.genPerday);
    renderGeneratorModal();
  });

  el.genMixGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-gen-mix]');
    if (!btn) return;
    state.generator.mixBias = btn.dataset.genMix;
    renderGeneratorModal();
  });

  el.genGearChips.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-gen-gear]');
    if (!chip) return;
    const gear = chip.dataset.genGear;
    if (state.generator.selectedGear.has(gear)) state.generator.selectedGear.delete(gear);
    else state.generator.selectedGear.add(gear);
    renderGeneratorModal();
  });

  el.btnGenAllGear.addEventListener('click', () => {
    state.generator.selectedGear.clear();
    renderGeneratorModal();
  });

  el.genAutoScale.addEventListener('change', () => {
    state.generator.autoScaleByTier = el.genAutoScale.checked;
    renderGeneratorModal();
  });

  el.btnRunGenerator.addEventListener('click', runDynamicGenerator);

  el.btnClearWeek.addEventListener('click', () => {
    if (!state.armedClearWeek) {
      state.armedClearWeek = true;
      renderWeeklyBoard();
      setTimeout(() => {
        if (state.armedClearWeek) {
          state.armedClearWeek = false;
          renderWeeklyBoard();
        }
      }, 4000);
      return;
    }
    state.armedClearWeek = false;
    DAY_KEYS.forEach((dk) => {
      state.weekly[dk].items = [];
      state.session.completedSets[dk] = {};
    });
    persistAll();
    renderBankList();
    renderWeeklyBoard();
    renderSessionTab();
    showToast('Cleared all 3 workout days.', 'amber');
  });

  // Exercise Modal Form
  el.exerciseForm.addEventListener('submit', handleSaveExercise);
  el.exTier.addEventListener('change', () => {
    const curDesc = el.exTierDesc.value.trim();
    const isDefault = Object.values(DEFAULT_TIER_DESCRIPTIONS).includes(curDesc) || curDesc === '';
    if (isDefault) {
      el.exTierDesc.value = DEFAULT_TIER_DESCRIPTIONS[el.exTier.value] || '';
    }
  });

  el.gearQuickPick.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-add-gear]');
    if (!chip) return;
    const gear = chip.dataset.addGear;
    const current = el.exGear.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!current.some((g) => g.toLowerCase() === gear.toLowerCase())) {
      current.push(gear);
      el.exGear.value = current.join(', ');
    }
  });

  // Import CSV Modal
  el.csvFileInput.addEventListener('change', (e) => {
    handleCsvFileSelected(e.target.files?.[0] || null);
  });
  el.btnConfirmImport.addEventListener('click', confirmCsvImport);

  // System Modal Buttons
  el.btnSysExport.addEventListener('click', exportCsv);
  el.btnSysImport.addEventListener('click', () => {
    closeModal(el.systemModal);
    openModal(el.importModal);
  });

  el.btnResetBankDefault.addEventListener('click', async () => {
    state.bank = await loadInitialCsvBank();
    DAY_KEYS.forEach((dk) => {
      state.weekly[dk].items = state.weekly[dk].items.filter((i) => Boolean(getExerciseById(i.exerciseId)));
    });
    persistAll();
    closeModal(el.systemModal);
    renderAll();
    showToast('Restored default 26-row exercise bank from CSV.');
  });

  el.btnFactoryReset.addEventListener('click', async () => {
    if (!state.armedFactoryReset) {
      state.armedFactoryReset = true;
      el.btnFactoryReset.textContent = 'Click Again to Confirm Reset';
      setTimeout(() => {
        state.armedFactoryReset = false;
        el.btnFactoryReset.textContent = 'Reset All Local Data';
      }, 4000);
      return;
    }
    state.armedFactoryReset = false;
    el.btnFactoryReset.textContent = 'Reset All Local Data';
    clearAllSavedData();
    state.bank = await loadInitialCsvBank();
    state.unlockedTiers = createDefaultUnlockedTiers();
    state.weekly = createDefaultWeekly();
    state.session = createDefaultSession();
    chronometer.reset();
    state.filters.search = '';
    el.searchInput.value = '';
    state.filters.tiers.clear();
    state.filters.types.clear();
    state.filters.gear.clear();
    state.filters.focus.clear();
    persistAll();
    closeModal(el.systemModal);
    renderAll();
    showToast('All local data reset to factory baseline.', 'amber');
  });

  // Modal Close Controls & Backdrop Click & Escape Key
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = document.getElementById(btn.dataset.closeModal);
      if (modal) closeModal(modal);
    });
  });

  [el.exerciseModal, el.importModal, el.systemModal, el.generatorModal].forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop);
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      [el.exerciseModal, el.importModal, el.systemModal, el.generatorModal].forEach(closeModal);
    }
  });

  // Session Tracker & Guided Interval Timer Controls
  el.sessionDaySelector.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-session-day]');
    if (!btn) return;
    state.session.selectedDay = btn.dataset.sessionDay;
    state.timer.activeUid = null;
    state.timer.holdOverrideSec = null;
    chronometer.reset(30);
    saveSessionState(state.session);
    renderSessionTab();
  });

  el.sessionExerciseList.addEventListener('click', (e) => {
    const focusBtn = e.target.closest('[data-focus-timer-uid]');
    if (focusBtn) {
      state.timer.activeUid = focusBtn.dataset.focusTimerUid;
      state.timer.holdOverrideSec = null;
      chronometer.loadPhase('idle', 30, false);
      renderSessionTab();
      return;
    }

    const actionBtn = e.target.closest('[data-session-action]');
    if (actionBtn) {
      if (actionBtn.dataset.sessionAction === 'starter') {
        openGeneratorModal();
      } else if (actionBtn.dataset.sessionAction === 'builder') {
        state.ui.layoutMode = 'split';
        state.ui.mobileTab = 'weekly';
        saveUiPrefs(state.ui);
        applyLayoutState();
      }
      return;
    }

    const setBtn = e.target.closest('[data-toggle-set]');
    if (setBtn) {
      const dk = setBtn.dataset.day;
      const uid = setBtn.dataset.uid;
      const setIdx = Number(setBtn.dataset.toggleSet);
      const item = state.weekly[dk]?.items.find((i) => i.uid === uid);
      if (!item) return;

      const cur = new Set(getCompletedSetsForItem(dk, item));
      if (cur.has(setIdx)) cur.delete(setIdx);
      else cur.add(setIdx);

      if (!state.session.completedSets[dk]) state.session.completedSets[dk] = {};
      state.session.completedSets[dk][uid] = Array.from(cur).sort((a, b) => a - b);
      persistAll();
      renderSessionTab();
      return;
    }

    const allBtn = e.target.closest('[data-toggle-all-sets]');
    if (allBtn) {
      const dk = allBtn.dataset.day;
      const uid = allBtn.dataset.uid;
      const item = state.weekly[dk]?.items.find((i) => i.uid === uid);
      if (!item) return;

      const totalSets = Math.max(1, Number(item.sets) || 1);
      const cur = getCompletedSetsForItem(dk, item);
      if (!state.session.completedSets[dk]) state.session.completedSets[dk] = {};
      state.session.completedSets[dk][uid] =
        cur.length >= totalSets ? [] : Array.from({ length: totalSets }, (_, i) => i);
      persistAll();
      renderSessionTab();
    }
  });

  el.btnSessionGoBuilder.addEventListener('click', () => {
    state.ui.layoutMode = 'split';
    state.ui.mobileTab = 'weekly';
    saveUiPrefs(state.ui);
    applyLayoutState();
  });

  el.btnResetSessionProgress.addEventListener('click', () => {
    const dk = state.session.selectedDay || 'day1';
    state.session.completedSets[dk] = {};
    state.timer.activeUid = null;
    state.timer.holdOverrideSec = null;
    chronometer.reset(30);
    persistAll();
    renderSessionTab();
    showToast(`Reset set progression for ${state.weekly[dk].name}.`, 'amber');
  });

  el.btnChronoStart.addEventListener('click', () => {
    const ctx = getActiveSessionContext();
    if (!ctx.activeItem) return;

    if (chronometer.phase === 'idle' || chronometer.phase === 'complete') {
      if (ctx.isRepBased) {
        chronometer.loadPhase('rep_wait', 0, false);
      } else if (state.session.prepEnabled) {
        chronometer.loadPhase('prep', 5, true);
      } else {
        chronometer.loadPhase('hold', ctx.effectiveHoldSec, true);
      }
    } else {
      chronometer.start();
    }
  });

  el.btnChronoStop.addEventListener('click', () => chronometer.stop());
  el.btnChronoSkip.addEventListener('click', () => chronometer.skipPhase());

  el.btnChronoReset.addEventListener('click', () => {
    state.timer.holdOverrideSec = null;
    const ctx = getActiveSessionContext();
    chronometer.reset(ctx.effectiveHoldSec || 30);
    syncIdleTimerToActiveExercise();
    showToast('Timer reset.');
  });

  el.btnRepFinishSet.addEventListener('click', () => {
    beeper.ensureContext();
    advanceAfterCompletedSet({ skipped: false });
  });

  el.btnHoldMinus.addEventListener('click', () => {
    const ctx = getActiveSessionContext();
    const base = ctx.isRepBased ? 30 : ctx.effectiveHoldSec;
    state.timer.holdOverrideSec = Math.max(5, base - 5);
    if (chronometer.phase === 'idle' || chronometer.phase === 'rep_wait') {
      chronometer.loadPhase('idle', state.timer.holdOverrideSec, false);
    } else {
      chronometer.emitTick();
    }
  });

  el.btnHoldPlus.addEventListener('click', () => {
    const ctx = getActiveSessionContext();
    const base = ctx.isRepBased ? 25 : ctx.effectiveHoldSec;
    state.timer.holdOverrideSec = Math.min(300, base + 5);
    if (chronometer.phase === 'idle' || chronometer.phase === 'rep_wait') {
      chronometer.loadPhase('idle', state.timer.holdOverrideSec, false);
    } else {
      chronometer.emitTick();
    }
  });

  el.setRestGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-set-rest]');
    if (!btn) return;
    state.session.setRestSec = Number(btn.dataset.setRest);
    saveSessionState(state.session);
    renderChronoAudioState();
  });

  el.exRestGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ex-rest]');
    if (!btn) return;
    state.session.exerciseRestSec = Number(btn.dataset.exRest);
    saveSessionState(state.session);
    renderChronoAudioState();
  });

  el.btnPrepToggle.addEventListener('click', () => {
    state.session.prepEnabled = !state.session.prepEnabled;
    saveSessionState(state.session);
    renderChronoAudioState();
  });

  el.btnChronoMute.addEventListener('click', () => {
    state.session.muted = !state.session.muted;
    saveSessionState(state.session);
    renderChronoAudioState();
    showToast(state.session.muted ? 'Timer beep muted.' : 'Timer beep enabled.');
  });

  el.btnChronoTestBeep.addEventListener('click', () => {
    beeper.beep('test');
    showToast('Audio test tone emitted.');
  });

  // Android / Chrome PWA Install Prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    el.btnInstallPwa.hidden = false;
  });

  el.btnInstallPwa.addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    const { outcome } = await state.deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      showToast('Installing TET // KINETIC on device...');
    }
    state.deferredInstallPrompt = null;
    el.btnInstallPwa.hidden = true;
  });
}

// ============================================================================
// Bootstrap
// ============================================================================
async function init() {
  state.unlockedTiers = loadUnlockedTiers();
  state.weekly = loadWeekly();
  state.session = loadSessionState();
  state.ui = loadUiPrefs();

  const savedBank = loadSavedBank();
  if (savedBank) {
    state.bank = savedBank;
  } else {
    state.bank = await loadInitialCsvBank();
    saveBank(state.bank);
  }

  wireEvents();
  renderAll();
  syncIdleTimerToActiveExercise();

  // Register Service Worker for Android PWA Offline Caching
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();

