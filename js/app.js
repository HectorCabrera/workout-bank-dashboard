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
  ALL_DAY_KEYS,
  createDefaultUnlockedTiers,
  createDefaultWeekly,
  createDefaultSession,
  createDefaultHistory,
  loadSavedBank,
  saveBank,
  loadUnlockedTiers,
  saveUnlockedTiers,
  loadWeekly,
  saveWeekly,
  loadSessionState,
  saveSessionState,
  loadHistory,
  saveHistory,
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
import {
  getTodayIso,
  formatDisplayDate,
  getIntensityLevel,
  buildYearGrid,
  computeTrackerStats
} from './tracker.js';

// ============================================================================
// Application State
// ============================================================================
const state = {
  bank: [],
  unlockedTiers: createDefaultUnlockedTiers(),
  weekly: createDefaultWeekly(),
  session: createDefaultSession(),
  history: createDefaultHistory(),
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
    mobileDay: 'day1',
    theme: 'dark'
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
    setsPerExercise: 3,
    mixBias: 'balanced',
    autoScaleByTier: true,
    selectedGear: new Set()
  },
  timer: {
    activeUid: null,
    standaloneInterval: 1
  },
  tracker: {
    year: new Date().getFullYear(),
    selectedDate: getTodayIso()
  }
};

function getActiveDayKeys() {
  const n = [3, 4, 5].includes(Number(state.weekly.daysPerWeek)) ? Number(state.weekly.daysPerWeek) : 3;
  return ALL_DAY_KEYS.slice(0, n);
}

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
  weeklyPaneTitle: document.getElementById('weeklyPaneTitle'),
  weekDaysSwitch: document.getElementById('weekDaysSwitch'),
  weeklyAssignHint: document.getElementById('weeklyAssignHint'),
  weeklyTotalChip: document.getElementById('weeklyTotalChip'),
  kpiTotalEx: document.getElementById('kpiTotalEx'),
  kpiTotalSets: document.getElementById('kpiTotalSets'),
  kpiWeeklyMix: document.getElementById('kpiWeeklyMix'),
  weeklyBoard: document.getElementById('weeklyBoard'),
  mobileDayTabs: document.getElementById('mobileDayTabs'),
  mobNavWeeklyCnt: document.getElementById('mobNavWeeklyCnt'),
  syncStatusText: document.getElementById('syncStatusText'),
  btnAddExercise: document.getElementById('btnAddExercise'),
  btnImportCsv: document.getElementById('btnImportCsv'),
  btnExportCsv: document.getElementById('btnExportCsv'),
  btnThemeToggle: document.getElementById('btnThemeToggle'),
  themeToggleLabel: document.getElementById('themeToggleLabel'),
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
  btnExportJsonBackup: document.getElementById('btnExportJsonBackup'),
  btnImportJsonBackup: document.getElementById('btnImportJsonBackup'),
  jsonBackupInput: document.getElementById('jsonBackupInput'),
  btnResetBankDefault: document.getElementById('btnResetBankDefault'),
  btnFactoryReset: document.getElementById('btnFactoryReset'),
  mobNavSystem: document.getElementById('mobNavSystem'),
  toastRegion: document.getElementById('toastRegion'),
  // Session Tracker & Chronometer
  sessionPane: document.getElementById('sessionPane'),
  sessionProgressChip: document.getElementById('sessionProgressChip'),
  sessionSetsSwitch: document.getElementById('sessionSetsSwitch'),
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
  timerModeGroup: document.getElementById('timerModeGroup'),
  timerActiveBannerLabel: document.getElementById('timerActiveBannerLabel'),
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
  btnHoldAuto: document.getElementById('btnHoldAuto'),
  timerHoldVal: document.getElementById('timerHoldVal'),
  setRestLabel: document.getElementById('setRestLabel'),
  setRestGroup: document.getElementById('setRestGroup'),
  exRestRow: document.getElementById('exRestRow'),
  exRestGroup: document.getElementById('exRestGroup'),
  btnPrepToggle: document.getElementById('btnPrepToggle'),
  btnChronoMute: document.getElementById('btnChronoMute'),
  btnChronoTestBeep: document.getElementById('btnChronoTestBeep'),
  chronoNoteText: document.getElementById('chronoNoteText'),
  // Dynamic Plan Generator Modal
  generatorModal: document.getElementById('generatorModal'),
  genFocusOptions: document.getElementById('genFocusOptions'),
  genPerDayGroup: document.getElementById('genPerDayGroup'),
  genSetsGroup: document.getElementById('genSetsGroup'),
  genMixGroup: document.getElementById('genMixGroup'),
  genGearChips: document.getElementById('genGearChips'),
  btnGenAllGear: document.getElementById('btnGenAllGear'),
  genAutoScale: document.getElementById('genAutoScale'),
  genTelemetryBox: document.getElementById('genTelemetryBox'),
  btnRunGenerator: document.getElementById('btnRunGenerator'),
  generatorModalTitle: document.getElementById('generatorModalTitle'),
  // Tracker Tab
  trackerPane: document.getElementById('trackerPane'),
  trackerYearChip: document.getElementById('trackerYearChip'),
  btnTrackerPrevYear: document.getElementById('btnTrackerPrevYear'),
  trackerYearLabel: document.getElementById('trackerYearLabel'),
  btnTrackerNextYear: document.getElementById('btnTrackerNextYear'),
  btnTrackerLogToday: document.getElementById('btnTrackerLogToday'),
  trackerKpis: document.getElementById('trackerKpis'),
  heatmapSubtitle: document.getElementById('heatmapSubtitle'),
  heatmapMatrix: document.getElementById('heatmapMatrix'),
  trackerInspector: document.getElementById('trackerInspector'),
  trackerRecentList: document.getElementById('trackerRecentList')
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
  saveHistory(state.history);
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

  const activeDayKeys = getActiveDayKeys();

  el.bankList.innerHTML = filtered
    .map((ex) => {
      const cls = classifyType(ex.type);
      const isArmedDelete = state.armedDeleteId === ex.id;
      const quickDayButtons = activeDayKeys
        .map((dk, idx) => {
          const cnt = getScheduledCountInDay(dk, ex.id);
          return `<button type="button" class="quick-day-btn${cnt > 0 ? ' in-day' : ''}" data-add-to-day="${dk}" data-ex-id="${escapeHtml(ex.id)}">+D${idx + 1}${cnt > 0 ? ` (${cnt})` : ''}</button>`;
        })
        .join('');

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
            <span class="drag-hint" title="Drag this card onto any Day column">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="4" r="1.2"/><circle cx="11" cy="4" r="1.2"/>
                <circle cx="5" cy="8" r="1.2"/><circle cx="11" cy="8" r="1.2"/>
                <circle cx="5" cy="12" r="1.2"/><circle cx="11" cy="12" r="1.2"/>
              </svg>
              DRAG OR ASSIGN
            </span>
            <div class="quick-add-group">
              ${quickDayButtons}
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderWeeklyBoard() {
  const activeDayKeys = getActiveDayKeys();
  const dpw = activeDayKeys.length;
  if (!activeDayKeys.includes(state.ui.mobileDay)) {
    state.ui.mobileDay = 'day1';
  }

  el.weeklyPaneTitle.textContent = `${dpw}-Day Weekly Builder`;
  el.weeklyAssignHint.textContent = `DRAG CARDS OR CLICK +D1..+D${dpw}`;
  el.weeklyBoard.dataset.days = String(dpw);
  el.weekDaysSwitch.querySelectorAll('[data-week-days]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.weekDays) === dpw);
  });

  let weeklyExCount = 0;
  let weeklySetCount = 0;
  let weekIsoW = 0;
  let weekAniW = 0;

  activeDayKeys.forEach((dk) => {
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

  // Dynamically render mobile day tabs for 3, 4, or 5 days
  el.mobileDayTabs.innerHTML = activeDayKeys
    .map((dk, idx) => {
      const active = state.ui.mobileDay === dk;
      return `<button type="button" class="mobile-day-tab${active ? ' active' : ''}" data-mobile-day="${dk}" role="tab" aria-selected="${active}">D${idx + 1} <span class="mono">(${state.weekly[dk].items.length})</span></button>`;
    })
    .join('');
  el.mobNavWeeklyCnt.textContent = String(weeklyExCount);

  el.btnClearWeek.textContent = state.armedClearWeek ? 'Confirm Clear?' : 'Clear Week';
  el.btnClearWeek.className = state.armedClearWeek ? 'btn btn-sm btn-danger' : 'btn btn-sm btn-ghost';

  el.weeklyBoard.innerHTML = activeDayKeys.map((dayKey) => {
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

function getCircuitActiveRound(dayKey, validItems) {
  let minRound = Infinity;
  for (const item of validItems) {
    const sets = Math.max(1, Number(item.sets) || 1);
    const done = getCompletedSetsForItem(dayKey, item);
    for (let r = 0; r < sets; r++) {
      if (!done.includes(r)) {
        if (r < minRound) minRound = r;
        break;
      }
    }
  }
  return minRound === Infinity ? null : minRound;
}

function getActiveSessionContext() {
  const dayKey = state.session.selectedDay || 'day1';
  const day = state.weekly[dayKey];
  const validItems = day.items.filter((item) => Boolean(getExerciseById(item.exerciseId)));

  if (validItems.length === 0) {
    return { dayKey, validItems, activeIdx: -1, activeItem: null, activeEx: null, currentRound: 0 };
  }

  const currentRound = getCircuitActiveRound(dayKey, validItems);

  let activeIdx = validItems.findIndex((i) => i.uid === state.timer.activeUid);
  if (activeIdx === -1) {
    if (currentRound !== null) {
      activeIdx = validItems.findIndex((item) => {
        const sets = Math.max(1, Number(item.sets) || 1);
        return sets > currentRound && !getCompletedSetsForItem(dayKey, item).includes(currentRound);
      });
    }
    if (activeIdx === -1) activeIdx = 0;
    state.timer.activeUid = validItems[activeIdx].uid;
  }

  const activeItem = validItems[activeIdx];
  const activeEx = getExerciseById(activeItem.exerciseId);
  const totalSets = Math.max(1, Number(activeItem.sets) || 1);
  const completed = getCompletedSetsForItem(dayKey, activeItem);

  // Next uncompleted set index (0-based) on the active exercise
  let nextSetIdx = null;
  for (let s = 0; s < totalSets; s++) {
    if (!completed.includes(s)) {
      nextSetIdx = s;
      break;
    }
  }

  const parsedHoldSec = parseHoldSecondsFromTarget(activeItem.target);
  const hasCustomHold = state.session.customHoldSec !== null;
  const isRepBased = parsedHoldSec === null && !hasCustomHold;
  const effectiveHoldSec = hasCustomHold ? state.session.customHoldSec : (parsedHoldSec ?? 30);

  return {
    dayKey,
    validItems,
    activeIdx,
    activeItem,
    activeEx,
    totalSets,
    completed,
    nextSetIdx,
    currentRound: currentRound !== null ? currentRound : Math.max(0, totalSets - 1),
    parsedHoldSec,
    hasCustomHold,
    isRepBased,
    effectiveHoldSec
  };
}

function syncTodayTrackerFromSession(dayKey) {
  const stats = getDaySessionStats(dayKey);
  const todayIso = getTodayIso();
  const existing = state.history[todayIso];

  if (stats.doneSets > 0) {
    state.history[todayIso] = {
      date: todayIso,
      sets: stats.doneSets,
      exercises: stats.doneExercises,
      dayKey,
      dayName: state.weekly[dayKey]?.name || dayKey,
      completed: stats.totalSets > 0 && stats.doneSets >= stats.totalSets,
      manual: false,
      updatedAt: Date.now()
    };
  } else if (existing && !existing.manual) {
    delete state.history[todayIso];
  }
}

function markSetCompleted(dayKey, item, setIdx) {
  if (setIdx === null || setIdx === undefined) return;
  const cur = new Set(getCompletedSetsForItem(dayKey, item));
  cur.add(setIdx);
  if (!state.session.completedSets[dayKey]) state.session.completedSets[dayKey] = {};
  state.session.completedSets[dayKey][item.uid] = Array.from(cur).sort((a, b) => a - b);
  syncTodayTrackerFromSession(dayKey);
  persistAll();
  renderTrackerTab();
}

function advanceAfterCompletedSet({ skipped = false } = {}) {
  const ctx = getActiveSessionContext();
  if (!ctx.activeItem) return;

  const completedRound = ctx.nextSetIdx !== null ? ctx.nextSetIdx : ctx.currentRound;
  if (ctx.nextSetIdx !== null) {
    markSetCompleted(ctx.dayKey, ctx.activeItem, ctx.nextSetIdx);
  }

  // Circuit round-robin: look for the next exercise needing this SAME round (after activeIdx, then wrap within same round)
  const items = ctx.validItems;
  const needsRound = (item, r) => {
    const sets = Math.max(1, Number(item.sets) || 1);
    return sets > r && !getCompletedSetsForItem(ctx.dayKey, item).includes(r);
  };

  let nextSameRound = null;
  for (let i = ctx.activeIdx + 1; i < items.length; i++) {
    if (needsRound(items[i], completedRound)) {
      nextSameRound = items[i];
      break;
    }
  }
  if (!nextSameRound) {
    for (let i = 0; i <= ctx.activeIdx; i++) {
      if (needsRound(items[i], completedRound)) {
        nextSameRound = items[i];
        break;
      }
    }
  }

  if (nextSameRound) {
    // Move to next exercise in the same round -> Short Move Rest (10/20/30s)
    // IMPORTANT: Keep state.session.customHoldSec sticky!
    if (!skipped) beeper.beep('holdComplete');
    state.timer.activeUid = nextSameRound.uid;
    renderSessionTab();
    chronometer.loadPhase('set_rest', state.session.setRestSec, true);
    const nextEx = getExerciseById(nextSameRound.exerciseId);
    showToast(`Rest ${state.session.setRestSec}s → Next: ${nextEx?.exercise || 'next move'}.`);
    return;
  }

  // Current round is finished! Find the lowest remaining incomplete round across all exercises
  const nextRound = getCircuitActiveRound(ctx.dayKey, items);
  if (nextRound !== null) {
    const nextRoundFirst = items.find((item) => needsRound(item, nextRound));
    if (nextRoundFirst) {
      if (!skipped) beeper.beep('holdComplete');
      state.timer.activeUid = nextRoundFirst.uid;
      renderSessionTab();
      chronometer.loadPhase('exercise_rest', state.session.exerciseRestSec, true);
      const mins = Math.round(state.session.exerciseRestSec / 60);
      showToast(`Round ${completedRound + 1} complete! Rest ${mins}m before Round ${nextRound + 1}.`);
      return;
    }
  }

  // All sets of all exercises completed!
  if (!skipped) beeper.beep('sessionComplete');
  renderSessionTab();
  chronometer.loadPhase('complete', 0, false);
  showToast('Session complete! All rounds finished.');
}

function getStandaloneHoldSec() {
  return state.session.customHoldSec ?? 30;
}

function handleTimerPhaseComplete(finishedPhase, { skipped = false } = {}) {
  const isStandalone = state.session.timerMode === 'standalone';

  if (isStandalone) {
    if (finishedPhase === 'prep') {
      if (!skipped) beeper.beep('go');
      chronometer.loadPhase('hold', getStandaloneHoldSec(), true);
      return;
    }
    if (finishedPhase === 'hold') {
      if (!skipped) beeper.beep('holdComplete');
      chronometer.loadPhase('set_rest', state.session.setRestSec, true);
      return;
    }
    if (finishedPhase === 'set_rest' || finishedPhase === 'exercise_rest') {
      if (!skipped) beeper.beep('go');
      state.timer.standaloneInterval += 1;
      chronometer.loadPhase('hold', getStandaloneHoldSec(), true);
      return;
    }
    return;
  }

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
      chronometer.loadPhase('idle', state.session.customHoldSec ?? 30, false);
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
  if (state.session.timerMode === 'standalone') {
    if (chronometer.phase === 'idle' || chronometer.phase === 'rep_wait' || chronometer.phase === 'complete') {
      chronometer.loadPhase('idle', getStandaloneHoldSec(), false);
    } else {
      chronometer.emitTick();
    }
    return;
  }

  const ctx = getActiveSessionContext();
  if (chronometer.phase === 'idle' || chronometer.phase === 'rep_wait') {
    if (!ctx.activeItem) {
      chronometer.loadPhase('idle', state.session.customHoldSec ?? 30, false);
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
  const isStandalone = state.session.timerMode === 'standalone';
  const ctx = getActiveSessionContext();

  // Active banner
  if (isStandalone) {
    el.timerActiveBannerLabel.textContent = 'STANDALONE INTERVAL MODE';
    el.timerActiveTitle.textContent = `Interval #${state.timer.standaloneInterval}`;
    el.timerActiveSub.textContent = `${getStandaloneHoldSec()}s HOLD ↔ ${state.session.setRestSec}s REST · NO WORKOUT TRACKING`;
  } else if (ctx.activeItem && ctx.activeEx) {
    const displaySetNum = ctx.nextSetIdx !== null ? ctx.nextSetIdx + 1 : ctx.totalSets;
    el.timerActiveBannerLabel.textContent = `CIRCUIT // ROUND ${ctx.currentRound + 1}`;
    el.timerActiveTitle.textContent = `${String(ctx.activeIdx + 1).padStart(2, '0')} // ${ctx.activeEx.exercise}`;
    el.timerActiveSub.textContent = `SET ${displaySetNum} OF ${ctx.totalSets} · ${ctx.activeItem.target}`;
  } else {
    el.timerActiveBannerLabel.textContent = 'ACTIVE MOVE // CIRCUIT';
    el.timerActiveTitle.textContent = 'No workout scheduled';
    el.timerActiveSub.textContent = 'Generate a workout or switch to Standalone';
  }

  // Hold time pill & Auto reset button
  if (isStandalone) {
    el.timerHoldVal.textContent = `${getStandaloneHoldSec()}s`;
    el.btnHoldAuto.hidden = true;
  } else {
    el.timerHoldVal.textContent = ctx.isRepBased ? 'REPS' : `${ctx.effectiveHoldSec || 30}s`;
    el.btnHoldAuto.hidden = state.session.customHoldSec === null;
  }

  // Elapsed session clock
  el.chronoElapsedDisplay.textContent = `${isStandalone ? 'ELAPSED' : 'SESSION'} ${snap.sessionElapsedText}`;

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
  if (!isStandalone && snap.phase === 'rep_wait') {
    el.chronoTimeDisplay.textContent = 'REPS';
    el.chronoRingProgress.style.strokeDashoffset = '0';
    el.chronoStatusBadge.textContent = 'REP MODE';
    el.chronoSubAlert.textContent = ctx.activeItem ? ctx.activeItem.target.toUpperCase() : 'PERFORM REPS';
  } else if (!isStandalone && snap.phase === 'complete') {
    el.chronoTimeDisplay.textContent = 'DONE';
    el.chronoRingProgress.style.strokeDashoffset = '0';
    el.chronoStatusBadge.textContent = 'COMPLETE';
    el.chronoSubAlert.textContent = 'ALL ROUNDS FINISHED';
  } else {
    el.chronoTimeDisplay.textContent = snap.remainingText;
    const offset = CHRONO_RING_CIRCUMFERENCE * snap.progress;
    el.chronoRingProgress.style.strokeDashoffset = offset.toFixed(2);

    const badgeMap = {
      idle: 'STANDBY',
      prep: 'GET READY',
      hold: snap.running ? 'HOLD' : 'PAUSED',
      set_rest: snap.running ? (isStandalone ? 'REST' : 'MOVE REST') : 'REST PAUSED',
      exercise_rest: snap.running ? 'ROUND REST' : 'REST PAUSED'
    };
    el.chronoStatusBadge.textContent = badgeMap[snap.phase] || 'STANDBY';

    if (snap.inWarning) {
      el.chronoSubAlert.textContent = `FINISHING IN ${snap.wholeRemainingSec}s`;
    } else if (snap.phase === 'prep') {
      el.chronoSubAlert.textContent = 'GET INTO POSITION';
    } else if (snap.phase === 'hold') {
      el.chronoSubAlert.textContent = 'MAINTAIN TENSION';
    } else if (snap.phase === 'set_rest') {
      el.chronoSubAlert.textContent = isStandalone ? 'RECOVER FOR NEXT INTERVAL' : 'NEXT EXERCISE UP';
    } else if (snap.phase === 'exercise_rest') {
      el.chronoSubAlert.textContent = 'ROUND COMPLETE · RECOVER';
    } else {
      el.chronoSubAlert.textContent = `HOLD TARGET: ${snap.phaseDurationSec}s`;
    }
  }

  // Rep Finish button visibility (Guided mode only)
  const showRepBtn = !isStandalone && Boolean(ctx.activeItem) && snap.phase === 'rep_wait';
  el.btnRepFinishSet.hidden = !showRepBtn;

  // Next Up Preview box during Move Rest & Round Rest (Guided mode only)
  if (!isStandalone && (snap.phase === 'set_rest' || snap.phase === 'exercise_rest') && ctx.activeEx) {
    el.timerNextUpBox.hidden = false;
    const label = snap.phase === 'exercise_rest' ? `NEXT ROUND (${ctx.currentRound + 1}) // SET UP` : 'NEXT EXERCISE // GET READY';
    el.timerNextUpBox.innerHTML = `
      <span class="micro-label" style="color:${snap.phase === 'exercise_rest' ? '#d6c8ff' : 'var(--teal)'};">${label}</span>
      <div class="timer-nextup-title">${escapeHtml(ctx.activeEx.exercise)}</div>
      <div class="mono" style="font-size:10.5px; color:var(--text-secondary);">GEAR: ${escapeHtml(ctx.activeEx.gearOptions)}</div>
      <div style="font-size:11.5px; color:var(--ulnar-preview-text, #f4dec8); margin-top:2px;"><strong style="color:var(--amber-soft); font-family:var(--font-mono); font-size:9.5px;">ULNAR MOD:</strong> ${escapeHtml(ctx.activeEx.ulnarModification)}</div>
    `;
  } else {
    el.timerNextUpBox.hidden = true;
  }

  // Control enable/disable states
  const canStart = (isStandalone || Boolean(ctx.activeItem)) && !snap.running && snap.phase !== 'rep_wait';
  el.btnChronoStart.disabled = !canStart;
  el.btnChronoStop.disabled = !snap.running;
  el.btnChronoSkip.disabled = snap.phase === 'idle' || snap.phase === 'complete' || snap.phase === 'rep_wait';
}

function renderChronoAudioState() {
  const isStandalone = state.session.timerMode === 'standalone';
  beeper.setMuted(state.session.muted);
  el.btnChronoMute.textContent = state.session.muted ? 'Beep: MUTED' : 'Beep: ON';
  el.btnChronoMute.setAttribute('aria-pressed', String(state.session.muted));
  el.btnChronoMute.classList.toggle('btn-amber', state.session.muted);

  el.btnPrepToggle.textContent = state.session.prepEnabled ? 'Prep 5s: ON' : 'Prep 5s: OFF';
  el.btnPrepToggle.setAttribute('aria-pressed', String(state.session.prepEnabled));
  el.btnPrepToggle.classList.toggle('btn-primary', state.session.prepEnabled);

  el.timerModeGroup.querySelectorAll('[data-timer-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.timerMode === state.session.timerMode);
  });

  el.exRestRow.hidden = isStandalone;
  el.setRestLabel.textContent = isStandalone ? 'Rest Time' : 'Move Rest';
  el.chronoNoteText.textContent = isStandalone
    ? 'STANDALONE LOOP: HOLD ↔ REST · DOES NOT ADVANCE WORKOUT'
    : 'CIRCUIT MODE: CYCLES 1 SET PER EXERCISE · BEEPS FINAL 5s';

  el.setRestGroup.querySelectorAll('[data-set-rest]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.setRest) === state.session.setRestSec);
  });
  el.exRestGroup.querySelectorAll('[data-ex-rest]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.exRest) === state.session.exerciseRestSec);
  });
}

function renderSessionTab() {
  const activeDayKeys = getActiveDayKeys();
  if (!activeDayKeys.includes(state.session.selectedDay)) {
    state.session.selectedDay = 'day1';
  }
  const activeDayKey = state.session.selectedDay || 'day1';
  const activeDay = state.weekly[activeDayKey];
  const activeStats = getDaySessionStats(activeDayKey);
  const activeBal = computeDayBalance(activeDay);

  el.sessionDaySelector.dataset.days = String(activeDayKeys.length);

  // 1. Day Selector Buttons (current week)
  el.sessionDaySelector.innerHTML = activeDayKeys.map((dk) => {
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

  // Highlight active Sets selector (uniform set count across active day, or defaultSets)
  const validForSets = activeDay.items.filter((i) => Boolean(getExerciseById(i.exerciseId)));
  const uniformSets =
    validForSets.length > 0 && validForSets.every((i) => Number(i.sets) === Number(validForSets[0].sets))
      ? Number(validForSets[0].sets)
      : (validForSets.length === 0 ? (state.weekly.defaultSets || 3) : null);
  el.sessionSetsSwitch.querySelectorAll('[data-session-sets]').forEach((btn) => {
    btn.classList.toggle('active', uniformSets !== null && Number(btn.dataset.sessionSets) === uniformSets);
  });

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

function renderTrackerTab() {
  const year = state.tracker.year;
  const dpw = getActiveDayKeys().length;
  const stats = computeTrackerStats(state.history, year, dpw);
  const { weeks, monthLabels } = buildYearGrid(year);

  el.trackerYearLabel.textContent = String(year);
  el.trackerYearChip.textContent = `${stats.yearWorkouts} WORKOUT${stats.yearWorkouts === 1 ? '' : 'S'}`;
  el.heatmapSubtitle.textContent = `${year} WORKOUT ACTIVITY · ${stats.yearSets} TOTAL SETS LOGGED`;

  // KPI strip
  el.trackerKpis.innerHTML = `
    <div class="tracker-kpi-card">
      <span class="micro-label">This Week Goal</span>
      <span class="tracker-kpi-val"><span class="emerald">${stats.thisWeekWorkouts}</span> / ${stats.weeklyGoal} DAYS</span>
    </div>
    <div class="tracker-kpi-card">
      <span class="micro-label">${year} Workouts</span>
      <span class="tracker-kpi-val"><span class="accent">${stats.yearWorkouts}</span></span>
    </div>
    <div class="tracker-kpi-card">
      <span class="micro-label">${year} Total Sets</span>
      <span class="tracker-kpi-val"><span class="accent">${stats.yearSets}</span></span>
    </div>
    <div class="tracker-kpi-card">
      <span class="micro-label">Current Streak</span>
      <span class="tracker-kpi-val"><span class="emerald">${stats.currentStreak}d</span></span>
    </div>
    <div class="tracker-kpi-card">
      <span class="micro-label">Longest Streak</span>
      <span class="tracker-kpi-val">${stats.longestStreak}d</span>
    </div>
  `;

  // Month label row positioned above corresponding week columns
  const monthByCol = new Map(monthLabels.map((m) => [m.colIndex, m.label]));
  const monthsRowHtml = weeks
    .map((_, idx) => `<span class="hm-month-label">${monthByCol.get(idx) || ''}</span>`)
    .join('');

  // 7-row x N-week grid
  const weeksHtml = weeks
    .map((week) => {
      const cells = week
        .map((cell) => {
          const entry = state.history[cell.iso];
          const lvl = cell.inYear ? getIntensityLevel(entry) : 0;
          const isToday = cell.iso === stats.todayIso;
          const isSelected = cell.iso === state.tracker.selectedDate;
          const title = entry && entry.sets > 0
            ? `${formatDisplayDate(cell.iso)}: ${entry.sets} sets (${entry.dayName || 'Workout'})`
            : `${formatDisplayDate(cell.iso)}: No workout logged`;
          return `<button
            type="button"
            class="hm-cell lvl-${lvl}${cell.inYear ? '' : ' outside'}${isToday ? ' today' : ''}${isSelected ? ' selected' : ''}"
            data-hm-date="${cell.iso}"
            title="${escapeHtml(title)}"
            aria-label="${escapeHtml(title)}"
          ></button>`;
        })
        .join('');
      return `<div class="hm-week-col">${cells}</div>`;
    })
    .join('');

  el.heatmapMatrix.innerHTML = `
    <div class="hm-months-row">${monthsRowHtml}</div>
    <div class="hm-grid-wrap">
      <div class="hm-weekdays" aria-hidden="true">
        <span class="hm-weekday-label"></span>
        <span class="hm-weekday-label">Mon</span>
        <span class="hm-weekday-label"></span>
        <span class="hm-weekday-label">Wed</span>
        <span class="hm-weekday-label"></span>
        <span class="hm-weekday-label">Fri</span>
        <span class="hm-weekday-label"></span>
      </div>
      <div class="hm-weeks">${weeksHtml}</div>
    </div>
  `;

  // Selected Date Inspector
  const selIso = state.tracker.selectedDate || stats.todayIso;
  const selEntry = state.history[selIso];
  const activeDayKeys = getActiveDayKeys();
  const dayOptions = [
    ...activeDayKeys.map((dk) => ({ value: dk, label: state.weekly[dk].name })),
    { value: 'custom', label: 'Custom Session' }
  ];
  const curDayKey = selEntry?.dayKey || 'day1';
  const curSets = selEntry?.sets ?? 15;

  el.trackerInspector.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
      <div>
        <span class="micro-label">SELECTED DATE LOG</span>
        <div class="display-font" style="font-size:17px; font-weight:700;">${escapeHtml(formatDisplayDate(selIso))}</div>
      </div>
      <span class="count-chip">${selEntry && selEntry.sets > 0 ? `${selEntry.sets} SETS` : 'NO LOG'}</span>
    </div>

    <div class="form-grid">
      <div class="form-field">
        <label class="form-label" for="trackerDaySelect">Workout Day</label>
        <select id="trackerDaySelect" class="input-field">
          ${dayOptions
            .map(
              (opt) =>
                `<option value="${escapeHtml(opt.value)}"${opt.value === curDayKey ? ' selected' : ''}>${escapeHtml(opt.label)}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="form-field">
        <label class="form-label" for="trackerSetsInput">Sets Completed</label>
        <input type="number" id="trackerSetsInput" class="input-field mono" min="1" max="60" value="${escapeHtml(curSets)}" />
      </div>
    </div>

    <div style="display:flex; gap:8px; flex-wrap:wrap;">
      <button type="button" class="btn btn-primary btn-sm" id="btnTrackerSaveDate">${selEntry && selEntry.sets > 0 ? 'Update Log' : 'Mark Completed'}</button>
      ${selEntry && selEntry.sets > 0 ? '<button type="button" class="btn btn-danger btn-sm" id="btnTrackerClearDate">Clear Date</button>' : ''}
    </div>
  `;

  // Recent Logged Sessions
  if (stats.recentEntries.length === 0) {
    el.trackerRecentList.innerHTML =
      '<span class="micro-label" style="color:var(--text-dim); padding:10px 0;">No workouts logged yet. Complete sets in the Session tab or click any square above to log a workout.</span>';
  } else {
    el.trackerRecentList.innerHTML = stats.recentEntries
      .map((entry) => {
        const lvl = getIntensityLevel(entry);
        return `
          <button type="button" class="tracker-recent-row" data-hm-date="${escapeHtml(entry.date)}">
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="hm-cell lvl-${lvl}" style="flex-shrink:0;"></span>
              <div>
                <div class="mono" style="font-size:11.5px; color:var(--text-primary);">${escapeHtml(formatDisplayDate(entry.date))}</div>
                <div style="font-size:11.5px; color:var(--text-secondary);">${escapeHtml(entry.dayName || 'Workout')}</div>
              </div>
            </div>
            <span class="count-chip">${entry.sets} SETS</span>
          </button>
        `;
      })
      .join('');
  }
}

function applyTheme() {
  const isLight = state.ui.theme === 'light';
  document.documentElement.dataset.theme = isLight ? 'light' : 'dark';
  el.themeToggleLabel.innerHTML = isLight ? '&#9790; Dark' : '&#9728; Light';
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isLight ? '#EDF3F9' : '#070B10');
}

function applyLayoutState() {
  applyTheme();
  el.workspace.classList.remove('mode-bank', 'mode-weekly', 'mode-session', 'mode-tracker');
  if (state.ui.layoutMode === 'bank') el.workspace.classList.add('mode-bank');
  if (state.ui.layoutMode === 'weekly') el.workspace.classList.add('mode-weekly');
  if (state.ui.layoutMode === 'session') el.workspace.classList.add('mode-session');
  if (state.ui.layoutMode === 'tracker') el.workspace.classList.add('mode-tracker');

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
  renderTrackerTab();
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
    sets: state.weekly.defaultSets || 3,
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

  // Sync Sets Per Exercise buttons
  el.genSetsGroup.querySelectorAll('[data-gen-sets]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.genSets) === state.generator.setsPerExercise);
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

  const dpw = getActiveDayKeys().length;
  el.generatorModalTitle.textContent = `Generate ${dpw}-Day Plan`;
  el.btnRunGenerator.textContent = `Generate ${dpw}-Day Plan`;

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
  // Pre-sync with any active Gear filter from Bank Explorer and preferred defaultSets
  state.generator.selectedGear = new Set(state.filters.gear);
  state.generator.setsPerExercise = Math.min(5, Math.max(1, state.weekly.defaultSets || 3));
  renderGeneratorModal();
  openModal(el.generatorModal);
}

function runDynamicGenerator() {
  const activeDayKeys = getActiveDayKeys();
  const res = generateWeeklyPlan({
    bank: state.bank,
    unlockedTiers: state.unlockedTiers,
    dayKeys: activeDayKeys,
    focusMode: state.generator.focusMode,
    perDay: state.generator.perDay,
    setsPerExercise: state.generator.setsPerExercise,
    mixBias: state.generator.mixBias,
    autoScaleByTier: state.generator.autoScaleByTier,
    selectedGear: state.generator.selectedGear
  });

  if (!res.ok) {
    showToast(res.reason || 'Unable to generate plan.', 'amber');
    return;
  }

  state.weekly.defaultSets = state.generator.setsPerExercise;
  activeDayKeys.forEach((dk) => {
    state.weekly[dk].items = res.days[dk];
    state.session.completedSets[dk] = {};
  });

  persistAll();
  closeModal(el.generatorModal);
  renderAll();
  const focusLabel = FOCUS_MODES[state.generator.focusMode]?.label || 'Full Body';
  showToast(`Generated ${activeDayKeys.length}-day ${focusLabel} week (${res.perDayActual} moves/day · ${state.generator.setsPerExercise} sets).`);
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
  ALL_DAY_KEYS.forEach((dk) => {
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
    ALL_DAY_KEYS.forEach((dk) => {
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

  el.genSetsGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-gen-sets]');
    if (!btn) return;
    state.generator.setsPerExercise = Number(btn.dataset.genSets);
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
    getActiveDayKeys().forEach((dk) => {
      state.weekly[dk].items = [];
      state.session.completedSets[dk] = {};
    });
    persistAll();
    renderBankList();
    renderWeeklyBoard();
    renderSessionTab();
    showToast(`Cleared all ${getActiveDayKeys().length} active workout days.`, 'amber');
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
    ALL_DAY_KEYS.forEach((dk) => {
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
    state.history = createDefaultHistory();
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

  // Session Sets Selector (applies chosen set count to all exercises in active day + sets defaultSets)
  el.sessionSetsSwitch.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-session-sets]');
    if (!btn) return;
    const nextSets = Math.min(10, Math.max(1, Number(btn.dataset.sessionSets) || 3));
    const dk = state.session.selectedDay || 'day1';
    state.weekly.defaultSets = nextSets;
    state.weekly[dk].items.forEach((item) => {
      item.sets = nextSets;
      // Trim completed set indices beyond new set count while preserving valid ones
      const done = state.session.completedSets?.[dk]?.[item.uid];
      if (Array.isArray(done)) {
        state.session.completedSets[dk][item.uid] = done.filter((idx) => idx < nextSets);
      }
    });
    syncTodayTrackerFromSession(dk);
    persistAll();
    renderWeeklyBoard();
    renderSessionTab();
    renderTrackerTab();
    showToast(`Set target updated to ${nextSets} set${nextSets === 1 ? '' : 's'} per exercise.`);
  });

  // Session Tracker & Guided/Standalone Interval Timer Controls
  el.timerModeGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-timer-mode]');
    if (!btn) return;
    const mode = btn.dataset.timerMode === 'standalone' ? 'standalone' : 'guided';
    if (state.session.timerMode === mode) return;
    state.session.timerMode = mode;
    state.timer.standaloneInterval = 1;
    chronometer.reset(mode === 'standalone' ? getStandaloneHoldSec() : (getActiveSessionContext().effectiveHoldSec || 30));
    saveSessionState(state.session);
    renderChronoAudioState();
    syncIdleTimerToActiveExercise();
    showToast(mode === 'standalone' ? 'Standalone timer mode enabled.' : 'Workout Guided circuit mode enabled.');
  });

  el.sessionDaySelector.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-session-day]');
    if (!btn) return;
    state.session.selectedDay = btn.dataset.sessionDay;
    state.timer.activeUid = null;
    chronometer.reset(state.session.customHoldSec ?? 30);
    saveSessionState(state.session);
    renderSessionTab();
  });

  el.sessionExerciseList.addEventListener('click', (e) => {
    const focusBtn = e.target.closest('[data-focus-timer-uid]');
    if (focusBtn) {
      state.timer.activeUid = focusBtn.dataset.focusTimerUid;
      if (state.session.timerMode === 'guided') {
        chronometer.loadPhase('idle', getActiveSessionContext().effectiveHoldSec || 30, false);
      }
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
      syncTodayTrackerFromSession(dk);
      persistAll();
      renderSessionTab();
      renderTrackerTab();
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
      syncTodayTrackerFromSession(dk);
      persistAll();
      renderSessionTab();
      renderTrackerTab();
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
    chronometer.reset(state.session.customHoldSec ?? 30);
    persistAll();
    renderSessionTab();
    showToast(`Reset set progression for ${state.weekly[dk].name}.`, 'amber');
  });

  el.btnChronoStart.addEventListener('click', () => {
    const isStandalone = state.session.timerMode === 'standalone';
    if (isStandalone) {
      if (chronometer.phase === 'idle' || chronometer.phase === 'complete') {
        if (state.session.prepEnabled) {
          chronometer.loadPhase('prep', 5, true);
        } else {
          chronometer.loadPhase('hold', getStandaloneHoldSec(), true);
        }
      } else {
        chronometer.start();
      }
      return;
    }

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
    state.timer.standaloneInterval = 1;
    const isStandalone = state.session.timerMode === 'standalone';
    const holdSec = isStandalone ? getStandaloneHoldSec() : (getActiveSessionContext().effectiveHoldSec || 30);
    chronometer.reset(holdSec);
    syncIdleTimerToActiveExercise();
    showToast('Timer reset.');
  });

  el.btnRepFinishSet.addEventListener('click', () => {
    beeper.ensureContext();
    advanceAfterCompletedSet({ skipped: false });
  });

  const adjustHoldSec = (delta) => {
    const isStandalone = state.session.timerMode === 'standalone';
    const ctx = getActiveSessionContext();
    const base = isStandalone
      ? getStandaloneHoldSec()
      : (ctx.isRepBased ? 30 : ctx.effectiveHoldSec);
    state.session.customHoldSec = Math.min(300, Math.max(5, base + delta));
    saveSessionState(state.session);
    if (chronometer.phase === 'idle' || chronometer.phase === 'rep_wait') {
      chronometer.loadPhase('idle', state.session.customHoldSec, false);
    } else {
      chronometer.emitTick();
    }
  };

  el.btnHoldMinus.addEventListener('click', () => adjustHoldSec(-5));
  el.btnHoldPlus.addEventListener('click', () => adjustHoldSec(5));

  el.btnHoldAuto.addEventListener('click', () => {
    state.session.customHoldSec = null;
    saveSessionState(state.session);
    syncIdleTimerToActiveExercise();
    showToast('Hold time reset to auto per exercise.');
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

  // 3 / 4 / 5-Day Work Week Selector (preserves Day 4 & Day 5 data when hidden)
  el.weekDaysSwitch.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-week-days]');
    if (!btn) return;
    const days = Number(btn.dataset.weekDays);
    if (![3, 4, 5].includes(days) || state.weekly.daysPerWeek === days) return;
    state.weekly.daysPerWeek = days;
    persistAll();
    renderAll();
    showToast(`Switched to ${days}-day work week.`);
  });

  // Dark / Light Theme Toggle
  el.btnThemeToggle.addEventListener('click', () => {
    state.ui.theme = state.ui.theme === 'light' ? 'dark' : 'light';
    saveUiPrefs(state.ui);
    applyTheme();
    showToast(state.ui.theme === 'light' ? 'Sky Tower Light theme enabled.' : 'Oblivion Dark theme enabled.');
  });

  // Tracker Tab Interactions
  el.btnTrackerPrevYear.addEventListener('click', () => {
    state.tracker.year -= 1;
    renderTrackerTab();
  });

  el.btnTrackerNextYear.addEventListener('click', () => {
    state.tracker.year += 1;
    renderTrackerTab();
  });

  el.btnTrackerLogToday.addEventListener('click', () => {
    const todayIso = getTodayIso();
    state.tracker.year = new Date().getFullYear();
    state.tracker.selectedDate = todayIso;
    const activeDayKey = state.session.selectedDay || 'day1';
    const dayStats = getDaySessionStats(activeDayKey);
    const sets = Math.max(1, dayStats.doneSets || dayStats.totalSets || 15);
    state.history[todayIso] = {
      date: todayIso,
      sets,
      exercises: dayStats.totalExercises || 5,
      dayKey: activeDayKey,
      dayName: state.weekly[activeDayKey]?.name || 'Workout',
      completed: true,
      manual: true,
      updatedAt: Date.now()
    };
    persistAll();
    renderTrackerTab();
    showToast(`Logged ${sets} sets for today (${todayIso}).`);
  });

  const handleSelectDate = (e) => {
    const target = e.target.closest('[data-hm-date]');
    if (!target) return;
    state.tracker.selectedDate = target.dataset.hmDate;
    renderTrackerTab();
  };
  el.heatmapMatrix.addEventListener('click', handleSelectDate);
  el.trackerRecentList.addEventListener('click', handleSelectDate);

  el.trackerInspector.addEventListener('click', (e) => {
    if (e.target.closest('#btnTrackerSaveDate')) {
      const iso = state.tracker.selectedDate || getTodayIso();
      const daySel = document.getElementById('trackerDaySelect');
      const setsInp = document.getElementById('trackerSetsInput');
      const dayKey = daySel?.value || 'day1';
      const sets = Math.min(60, Math.max(1, parseInt(setsInp?.value, 10) || 1));
      const dayName = dayKey === 'custom' ? 'Custom Session' : state.weekly[dayKey]?.name || 'Workout';

      state.history[iso] = {
        date: iso,
        sets,
        exercises: state.weekly[dayKey]?.items?.length || 0,
        dayKey,
        dayName,
        completed: sets >= 9,
        manual: true,
        updatedAt: Date.now()
      };
      persistAll();
      renderTrackerTab();
      showToast(`Saved ${sets} sets for ${iso}.`);
      return;
    }

    if (e.target.closest('#btnTrackerClearDate')) {
      const iso = state.tracker.selectedDate;
      if (iso && state.history[iso]) {
        delete state.history[iso];
        persistAll();
        renderTrackerTab();
        showToast(`Cleared workout log for ${iso}.`, 'amber');
      }
    }
  });

  // Full JSON Backup Export & Restore
  el.btnExportJsonBackup.addEventListener('click', () => {
    const payload = {
      app: 'TET_KINETIC',
      version: 1,
      exportedAt: new Date().toISOString(),
      bank: state.bank,
      unlockedTiers: state.unlockedTiers,
      weekly: state.weekly,
      session: state.session,
      history: state.history,
      ui: state.ui
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tet_kinetic_backup_${getTodayIso()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Exported full JSON backup.');
  });

  el.btnImportJsonBackup.addEventListener('click', () => el.jsonBackupInput.click());

  el.jsonBackupInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || !Array.isArray(parsed.bank) || parsed.bank.length === 0) {
        throw new Error('Invalid backup file (missing exercise bank).');
      }
      state.bank = parsed.bank;
      if (parsed.unlockedTiers) state.unlockedTiers = { ...createDefaultUnlockedTiers(), ...parsed.unlockedTiers };
      if (parsed.weekly) {
        const baseW = createDefaultWeekly();
        state.weekly = {
          daysPerWeek: [3, 4, 5].includes(Number(parsed.weekly.daysPerWeek)) ? Number(parsed.weekly.daysPerWeek) : 3
        };
        for (const dk of ALL_DAY_KEYS) {
          state.weekly[dk] = {
            ...baseW[dk],
            ...(parsed.weekly[dk] || {}),
            items: Array.isArray(parsed.weekly[dk]?.items) ? parsed.weekly[dk].items : []
          };
        }
      }
      if (parsed.session) {
        state.session = { ...createDefaultSession(), ...parsed.session };
      }
      if (parsed.history && typeof parsed.history === 'object') {
        state.history = parsed.history;
      }
      if (parsed.ui && typeof parsed.ui === 'object') {
        state.ui = { ...state.ui, ...parsed.ui };
      }
      persistAll();
      closeModal(el.systemModal);
      renderAll();
      syncIdleTimerToActiveExercise();
      showToast(`Restored full backup (${state.bank.length} exercises, ${Object.keys(state.history).length} logged days).`);
    } catch (err) {
      showToast(`Backup restore failed: ${err.message}`, 'amber');
    } finally {
      el.jsonBackupInput.value = '';
    }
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
  state.history = loadHistory();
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

