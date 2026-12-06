// Versioned localStorage persistence for TET // KINETIC

const STORAGE_KEYS = {
  BANK: 'tet_kinetic_v1_bank',
  UNLOCKED_TIERS: 'tet_kinetic_v1_unlocked_tiers',
  WEEKLY: 'tet_kinetic_v1_weekly',
  SESSION: 'tet_kinetic_v1_session',
  UI: 'tet_kinetic_v1_ui'
};

export function createDefaultUnlockedTiers() {
  // Beginner-only unlocked initially per Progression Control spec
  return {
    Beginner: true,
    Intermediate: false,
    Complex: false
  };
}

export function createDefaultWeekly() {
  return {
    day1: { id: 'day1', code: 'DAY 01', name: 'Day 1', items: [] },
    day2: { id: 'day2', code: 'DAY 02', name: 'Day 2', items: [] },
    day3: { id: 'day3', code: 'DAY 03', name: 'Day 3', items: [] }
  };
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
  return {
    day1: { ...defaults.day1, ...(data.day1 || {}), items: Array.isArray(data.day1?.items) ? data.day1.items : [] },
    day2: { ...defaults.day2, ...(data.day2 || {}), items: Array.isArray(data.day2?.items) ? data.day2.items : [] },
    day3: { ...defaults.day3, ...(data.day3 || {}), items: Array.isArray(data.day3?.items) ? data.day3.items : [] }
  };
}

export function saveWeekly(weekly) {
  return safeWrite(STORAGE_KEYS.WEEKLY, weekly);
}

export function createDefaultSession() {
  return {
    selectedDay: 'day1',
    muted: false,
    setRestSec: 20,
    exerciseRestSec: 120,
    prepEnabled: true,
    // completedSets[dayKey][itemUid] = [0, 1, ...] (0-based set indices completed)
    completedSets: {
      day1: {},
      day2: {},
      day3: {}
    }
  };
}

export function loadSessionState() {
  const data = safeRead(STORAGE_KEYS.SESSION);
  const defaults = createDefaultSession();
  if (!data || typeof data !== 'object') return defaults;
  return {
    selectedDay: ['day1', 'day2', 'day3'].includes(data.selectedDay) ? data.selectedDay : 'day1',
    muted: Boolean(data.muted),
    setRestSec: [10, 20, 30].includes(Number(data.setRestSec)) ? Number(data.setRestSec) : 20,
    exerciseRestSec: [60, 120, 180].includes(Number(data.exerciseRestSec)) ? Number(data.exerciseRestSec) : 120,
    prepEnabled: data.prepEnabled !== undefined ? Boolean(data.prepEnabled) : true,
    completedSets: {
      day1: data.completedSets?.day1 && typeof data.completedSets.day1 === 'object' ? data.completedSets.day1 : {},
      day2: data.completedSets?.day2 && typeof data.completedSets.day2 === 'object' ? data.completedSets.day2 : {},
      day3: data.completedSets?.day3 && typeof data.completedSets.day3 === 'object' ? data.completedSets.day3 : {}
    }
  };
}

export function saveSessionState(session) {
  return safeWrite(STORAGE_KEYS.SESSION, session);
}

export function loadUiPrefs() {
  const data = safeRead(STORAGE_KEYS.UI);
  return {
    layoutMode: data?.layoutMode || 'split',
    mobileTab: data?.mobileTab || 'bank',
    mobileDay: data?.mobileDay || 'day1'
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

