// GitHub-style Workout Contribution Heatmap & Streak Telemetry
// Uses local calendar dates (YYYY-MM-DD) to avoid UTC timezone drift.

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function toLocalIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayIso() {
  return toLocalIsoDate(new Date());
}

export function parseLocalIsoDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatDisplayDate(iso) {
  const dt = parseLocalIsoDate(iso);
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

/**
 * 5-level GitHub intensity scale (0..4) based on sets completed.
 */
export function getIntensityLevel(entry) {
  if (!entry || !entry.sets || entry.sets <= 0) return 0;
  const sets = Number(entry.sets) || 0;
  if (sets >= 15) return 4;
  if (sets >= 10) return 3;
  if (sets >= 5) return 2;
  return 1;
}

/**
 * Build a GitHub-style Sunday..Saturday weekly grid for a given calendar year.
 * Returns { weeks: Array<Array<{ iso, inYear, month, dayOfWeek }>>, monthLabels: Array<{ colIndex, label }> }
 */
export function buildYearGrid(year) {
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);

  // Pad start back to Sunday of Jan 1's week
  const start = new Date(jan1);
  start.setDate(start.getDate() - start.getDay());

  // Pad end forward to Saturday of Dec 31's week
  const end = new Date(dec31);
  end.setDate(end.getDate() + (6 - end.getDay()));

  const weeks = [];
  const monthLabels = [];
  const seenMonths = new Set();

  const cursor = new Date(start);
  let colIndex = 0;

  while (cursor <= end) {
    const week = [];
    for (let dow = 0; dow < 7; dow++) {
      const inYear = cursor.getFullYear() === year;
      const iso = toLocalIsoDate(cursor);
      const month = cursor.getMonth();

      if (inYear && !seenMonths.has(month)) {
        seenMonths.add(month);
        monthLabels.push({ colIndex, label: MONTH_NAMES[month] });
      }

      week.push({ iso, inYear, month, dayOfWeek: dow });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
    colIndex++;
  }

  return { weeks, monthLabels };
}

/**
 * Compute yearly, weekly, and streak analytics from history map.
 */
export function computeTrackerStats(history, year, daysPerWeek = 3) {
  const activeDates = Object.keys(history)
    .filter((iso) => history[iso] && Number(history[iso].sets) > 0)
    .sort();

  const yearPrefix = `${year}-`;
  let yearWorkouts = 0;
  let yearSets = 0;

  for (const iso of activeDates) {
    if (iso.startsWith(yearPrefix)) {
      yearWorkouts++;
      yearSets += Number(history[iso].sets) || 0;
    }
  }

  // Current calendar week (Monday -> Sunday)
  const today = new Date();
  const todayIso = toLocalIsoDate(today);
  const mondayOffset = (today.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset);
  let thisWeekWorkouts = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i);
    const iso = toLocalIsoDate(d);
    if (history[iso] && Number(history[iso].sets) > 0) {
      thisWeekWorkouts++;
    }
  }

  // Streaks (consecutive calendar days with logged workouts)
  const dateSet = new Set(activeDates);
  let currentStreak = 0;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!dateSet.has(toLocalIsoDate(cursor))) {
    // Allow streak to continue if yesterday was logged and today hasn't been logged yet
    cursor.setDate(cursor.getDate() - 1);
  }
  while (dateSet.has(toLocalIsoDate(cursor))) {
    currentStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  let longestStreak = 0;
  let run = 0;
  let prevTime = null;
  for (const iso of activeDates) {
    const dt = parseLocalIsoDate(iso);
    const t = Math.round(dt.getTime() / 86400000);
    if (prevTime !== null && t === prevTime + 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevTime = t;
  }

  const recentEntries = activeDates
    .slice()
    .reverse()
    .slice(0, 12)
    .map((iso) => history[iso]);

  return {
    todayIso,
    yearWorkouts,
    yearSets,
    thisWeekWorkouts,
    weeklyGoal: daysPerWeek,
    currentStreak,
    longestStreak,
    recentEntries
  };
}
