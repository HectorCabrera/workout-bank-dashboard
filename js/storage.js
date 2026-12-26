// Versioned localStorage persistence for TET // KINETIC

const STORAGE_KEYS = {
  BANK: 'tet_kinetic_v1_bank',
  UNLOCKED_TIERS: 'tet_kinetic_v1_unlocked_tiers',
  WEEKLY: 'tet_kinetic_v1_weekly',
  SESSION: 'tet_kinetic_v1_session',
  HISTORY: 'tet_kinetic_v1_history',
  UI: 'tet_kinetic_v1_ui'
};

export const ALL_DAY_KEYS = ['day1', 'day2', 'day3', 'day4', 'day5'];

export function createDefaultUnlockedTiers() {
  return {
    Beginner: true,
    Intermediate: false,
    Complex: false
  };
}

export function createDefaultWeekly() {
  return {
    daysPerWeek: 3,
    defaultSets: 3,
    day1: { id: 'day1', code: 'DAY 01', name: 'Day 1', items: [] },
    day2: { id: 'day2', code: 'DAY 02', name: 'Day 2', items: [] },
    day3: { id: 'day3', code: 'DAY 03', name: 'Day 3', items: [] },
    day4: { id: 'day4', code: 'DAY 04', name: 'Day 4', items: [] },
    day5: { id: 'day5', code: 'DAY 05', name: 'Day 5', items: [] }
  };
}

export function createDefaultSession() {
  return {
    selectedDay: 'day1',
    muted: false,
    setRestSec: 20,
    exerciseRestSec: 120,
    prepEnabled: true,
    timerMode: 'guided',
    customHoldSec: null,
    completedSets: {
      day1: {},
      day2: {},
      day3: {},
      day4: {},
      day5: {}
    }
  };
}

export function createDefaultHistory() {
  // Map of 'YYYY-MM-DD' -> { date, sets, exercises, dayKey, dayName, completed, manual, updatedAt }
  return {};
}

function safeRead(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedBank() {
  const data = safeRead(STORAGE_KEYS.BANK);
  return Array.isArray(data) && data.length > 0 ? data : null;
}

export function saveBank(bank) {
  return safeWrite(STORAGE_KEYS.BANK, bank);
}

export function loadUnlockedTiers() {
  const data = safeRead(STORAGE_KEYS.UNLOCKED_TIERS);
  if (data && typeof data === 'object') {
    return {
      Beginner: data.Beginner !== undefined ? Boolean(data.Beginner) : true,
      Intermediate: Boolean(data.Intermediate),
      Complex: Boolean(data.Complex)
    };
  }
  return createDefaultUnlockedTiers();
}

export function saveUnlockedTiers(tiers) {
  return safeWrite(STORAGE_KEYS.UNLOCKED_TIERS, tiers);
}

export function loadWeekly() {
  const data = safeRead(STORAGE_KEYS.WEEKLY);
  const defaults = createDefaultWeekly();
  if (!data || typeof data !== 'object') return defaults;
  const dpw = [3, 4, 5].includes(Number(data.daysPerWeek)) ? Number(data.daysPerWeek) : 3;
  const rawDefSets = Number(data.defaultSets);
  const defaultSets = Number.isInteger(rawDefSets) && rawDefSets >= 1 && rawDefSets <= 10 ? rawDefSets : 3;
  const out = { daysPerWeek: dpw, defaultSets };
  for (const dk of ALL_DAY_KEYS) {
    out[dk] = {
      ...defaults[dk],
      ...(data[dk] || {}),
      items: Array.isArray(data[dk]?.items) ? data[dk].items : []
    };
  }
  return out;
}

export function saveWeekly(weekly) {
  return safeWrite(STORAGE_KEYS.WEEKLY, weekly);
}

export function loadSessionState() {
  const data = safeRead(STORAGE_KEYS.SESSION);
  const defaults = createDefaultSession();
  if (!data || typeof data !== 'object') return defaults;
  const completedSets = {};
  for (const dk of ALL_DAY_KEYS) {
    completedSets[dk] =
      data.completedSets?.[dk] && typeof data.completedSets[dk] === 'object'
        ? data.completedSets[dk]
        : {};
  }
  const parsedCustomHold = data.customHoldSec === null || data.customHoldSec === undefined ? NaN : Number(data.customHoldSec);
  return {
    selectedDay: ALL_DAY_KEYS.includes(data.selectedDay) ? data.selectedDay : 'day1',
    muted: Boolean(data.muted),
    setRestSec: [10, 20, 30].includes(Number(data.setRestSec)) ? Number(data.setRestSec) : 20,
    exerciseRestSec: [60, 120, 180].includes(Number(data.exerciseRestSec)) ? Number(data.exerciseRestSec) : 120,
    prepEnabled: data.prepEnabled !== undefined ? Boolean(data.prepEnabled) : true,
    timerMode: data.timerMode === 'standalone' ? 'standalone' : 'guided',
    customHoldSec: Number.isFinite(parsedCustomHold) && parsedCustomHold >= 5 && parsedCustomHold <= 300 ? parsedCustomHold : null,
    completedSets
  };
}

export function saveSessionState(session) {
  return safeWrite(STORAGE_KEYS.SESSION, session);
}

export function loadHistory() {
  const data = safeRead(STORAGE_KEYS.HISTORY);
  return data && typeof data === 'object' && !Array.isArray(data) ? data : createDefaultHistory();
}

export function saveHistory(history) {
  return safeWrite(STORAGE_KEYS.HISTORY, history);
}

export function loadUiPrefs() {
  const data = safeRead(STORAGE_KEYS.UI);
  return {
    layoutMode: data?.layoutMode || 'split',
    mobileTab: data?.mobileTab || 'bank',
    mobileDay: ALL_DAY_KEYS.includes(data?.mobileDay) ? data.mobileDay : 'day1',
    theme: data?.theme === 'light' ? 'light' : 'dark'
  };
}

export function saveUiPrefs(prefs) {
  return safeWrite(STORAGE_KEYS.UI, prefs);
}

export function clearAllSavedData() {
  try {
    Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}
