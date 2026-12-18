import {
  ActivityEntry,
  ActivityFormInput,
  ActivityValidationErrors,
  BadgeStatus,
  CategoryBreakdownItem,
  DailyRhythmPoint,
  SmartAlert,
  StreakInfo,
  WeeklyDashboardStats,
  WeeklyRecapStats,
} from '../types/fitness';
import {
  addDaysISO,
  formatShortWeekday,
  getLast7DaysRange,
  getTodayLocalISO,
  isValidISODate,
} from './dateUtils';

const CATEGORY_COLORS: Record<string, string> = {
  Walking: '#0ea5e9',
  Cycling: '#10b981',
  Sports: '#f59e0b',
  Running: '#f43f5e',
  'Strength/Home Workout': '#8b5cf6',
  'Stretching/Yoga': '#14b8a6',
  'Active Break': '#ec4899',
};

const FALLBACK_COLORS = ['#6366f1', '#06b6d4', '#84cc16', '#f97316', '#d946ef'];

export function getActivityColor(activity: string): string {
  if (CATEGORY_COLORS[activity]) {
    return CATEGORY_COLORS[activity];
  }
  let hash = 0;
  for (let i = 0; i < activity.length; i += 1) {
    hash = (hash * 31 + activity.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
}

/**
 * Strictly validates all activity form fields and returns clear error messages.
 */
export function validateActivityForm(
  input: ActivityFormInput,
  todayISO: string = getTodayLocalISO(),
): { valid: boolean; errors: ActivityValidationErrors } {
  const errors: ActivityValidationErrors = {};

  const trimmedDate = input.date.trim();
  if (!trimmedDate) {
    errors.date = 'Please choose a date for this activity.';
  } else if (!isValidISODate(trimmedDate)) {
    errors.date = 'Enter a valid calendar date (YYYY-MM-DD).';
  } else if (trimmedDate > todayISO) {
    errors.date = 'Future dates cannot be logged. Pick today or an earlier date.';
  }

  const trimmedActivity = input.activity.trim();
  if (!trimmedActivity) {
    errors.activity = 'Please select or enter an activity name.';
  } else if (trimmedActivity.length > 50) {
    errors.activity = 'Activity name must be 50 characters or fewer.';
  }

  const rawMinutes = input.minutes.trim();
  const parsedMinutes = Number(rawMinutes);
  if (!rawMinutes) {
    errors.minutes = 'Enter how many minutes you moved.';
  } else if (!Number.isFinite(parsedMinutes) || parsedMinutes <= 0) {
    errors.minutes = 'Minutes must be a positive number greater than 0.';
  } else if (parsedMinutes > 1440) {
    errors.minutes = 'A single entry cannot exceed 1,440 minutes (24 hours).';
  }

  const rawEnergy = input.energy.trim();
  const parsedEnergy = Number(rawEnergy);
  if (!rawEnergy) {
    errors.energy = 'Select an energy rating from 1 to 5.';
  } else if (!Number.isInteger(parsedEnergy) || parsedEnergy < 1 || parsedEnergy > 5) {
    errors.energy = 'Energy after activity must be a whole number from 1 to 5.';
  }

  if (input.note.trim().length > 240) {
    errors.note = 'Notes must be 240 characters or fewer.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Sorts entries newest-first (by calendar date descending, then creation timestamp descending).
 */
export function sortEntriesNewestFirst(entries: ActivityEntry[]): ActivityEntry[] {
  return [...entries].sort((a, b) => {
    if (a.date !== b.date) {
      return b.date.localeCompare(a.date);
    }
    return b.createdAt - a.createdAt;
  });
}

/**
 * Computes dashboard metrics for the current 7-day window (today and prior 6 days).
 */
export function computeWeeklyDashboardStats(
  entries: ActivityEntry[],
  weeklyGoal: number,
  todayISO: string = getTodayLocalISO(),
): WeeklyDashboardStats {
  const { startISO, endISO, dates } = getLast7DaysRange(todayISO);
  const windowEntries = entries.filter(
    (entry) => entry.date >= startISO && entry.date <= endISO && entry.minutes > 0,
  );

  const totalMinutes = windowEntries.reduce((sum, entry) => sum + entry.minutes, 0);
  const activeDatesSet = new Set(windowEntries.map((entry) => entry.date));
  const activeDays = activeDatesSet.size;

  const safeGoal = Math.max(1, weeklyGoal);
  const completionPercent = Math.min(100, Math.round((totalMinutes / safeGoal) * 100));
  const remainingMinutes = Math.max(0, safeGoal - totalMinutes);
  const surplusMinutes = Math.max(0, totalMinutes - safeGoal);

  const categoryTotals = new Map<string, { minutes: number; count: number }>();
  for (const entry of windowEntries) {
    const existing = categoryTotals.get(entry.activity) ?? { minutes: 0, count: 0 };
    categoryTotals.set(entry.activity, {
      minutes: existing.minutes + entry.minutes,
      count: existing.count + 1,
    });
  }

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(categoryTotals.entries())
    .map(([activity, data]) => ({
      activity,
      minutes: Math.round(data.minutes * 10) / 10,
      count: data.count,
      percentage: totalMinutes > 0 ? Math.round((data.minutes / totalMinutes) * 100) : 0,
      color: getActivityColor(activity),
    }))
    .sort((a, b) => b.minutes - a.minutes);

  const minutesByDate = new Map<string, number>();
  for (const entry of windowEntries) {
    minutesByDate.set(entry.date, (minutesByDate.get(entry.date) ?? 0) + entry.minutes);
  }

  const dailyRhythm: DailyRhythmPoint[] = dates.map((date) => {
    const { shortDay, dayNumber } = formatShortWeekday(date);
    return {
      date,
      shortDay,
      dayNumber,
      minutes: Math.round((minutesByDate.get(date) ?? 0) * 10) / 10,
      isToday: date === todayISO,
    };
  });

  return {
    windowStart: startISO,
    windowEnd: endISO,
    totalMinutes: Math.round(totalMinutes * 10) / 10,
    activeDays,
    completionPercent,
    remainingMinutes: Math.round(remainingMinutes * 10) / 10,
    surplusMinutes: Math.round(surplusMinutes * 10) / 10,
    categoryBreakdown,
    dailyRhythm,
  };
}

/**
 * Computes consecutive active day streaks and earned movement badges.
 */
export function computeStreakAndBadges(
  entries: ActivityEntry[],
  weeklyGoal: number,
  todayISO: string = getTodayLocalISO(),
): StreakInfo {
  const validDates = Array.from(
    new Set(
      entries
        .filter((e) => e.minutes > 0 && isValidISODate(e.date) && e.date <= todayISO)
        .map((e) => e.date),
    ),
  ).sort();

  const dateSet = new Set(validDates);
  const loggedToday = dateSet.has(todayISO);
  const yesterdayISO = addDaysISO(todayISO, -1);

  let currentStreak = 0;
  let cursor = loggedToday ? todayISO : dateSet.has(yesterdayISO) ? yesterdayISO : null;

  while (cursor && dateSet.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysISO(cursor, -1);
  }

  let longestStreak = 0;
  let running = 0;
  let prevDate: string | null = null;
  for (const date of validDates) {
    if (prevDate && addDaysISO(prevDate, 1) === date) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) {
      longestStreak = running;
    }
    prevDate = date;
  }

  const weeklyStats = computeWeeklyDashboardStats(entries, weeklyGoal, todayISO);
  const bestStreak = Math.max(currentStreak, longestStreak);

  const badges: BadgeStatus[] = [
    {
      id: 'first-log',
      title: 'First Log',
      requirement: 'Log at least 1 movement session',
      earned: entries.length >= 1,
      progressLabel: entries.length >= 1 ? 'Unlocked' : '0 / 1 session',
      accentColor: '#0ea5e9',
    },
    {
      id: 'streak-3',
      title: '3-Day Streak',
      requirement: 'Move 3 days in a row',
      earned: bestStreak >= 3,
      progressLabel: bestStreak >= 3 ? 'Unlocked' : `${Math.min(currentStreak, 3)} / 3 days`,
      accentColor: '#f59e0b',
    },
    {
      id: 'streak-7',
      title: '7-Day Streak',
      requirement: 'Move 7 consecutive days',
      earned: bestStreak >= 7,
      progressLabel: bestStreak >= 7 ? 'Unlocked' : `${Math.min(currentStreak, 7)} / 7 days`,
      accentColor: '#10b981',
    },
    {
      id: 'goal-crusher',
      title: 'Goal Crusher',
      requirement: 'Hit your weekly active-minutes target',
      earned: weeklyStats.totalMinutes >= Math.max(1, weeklyGoal),
      progressLabel:
        weeklyStats.totalMinutes >= Math.max(1, weeklyGoal)
          ? 'Unlocked'
          : `${weeklyStats.completionPercent}% of goal`,
      accentColor: '#8b5cf6',
    },
  ];

  return {
    currentStreak,
    longestStreak,
    loggedToday,
    badges,
  };
}

/**
 * Computes live Smart Alerts (general movement prompts only, never medical advice).
 */
export function computeSmartAlerts(
  entries: ActivityEntry[],
  weeklyGoal: number,
  todayISO: string = getTodayLocalISO(),
): SmartAlert[] {
  const alerts: SmartAlert[] = [];

  // 1. 3-day inactivity check: check today, yesterday, and 2 days ago
  const threeDayStart = addDaysISO(todayISO, -2);
  const recentThreeDayEntries = entries.filter(
    (entry) => entry.date >= threeDayStart && entry.date <= todayISO && entry.minutes > 0,
  );

  if (recentThreeDayEntries.length === 0) {
    alerts.push({
      id: 'inactivity-3-day',
      kind: 'inactivity',
      title: 'Movement Check-In',
      message: 'No activity logged for 3 days. Time to move!',
    });
  }

  // 2. Dynamic weekly goal shortfall / completion prompt
  const weeklyStats = computeWeeklyDashboardStats(entries, weeklyGoal, todayISO);
  if (weeklyStats.remainingMinutes > 0) {
    const mins = weeklyStats.remainingMinutes;
    alerts.push({
      id: 'weekly-shortfall',
      kind: 'shortfall',
      title: 'Weekly Target Gap',
      message: `You're ${mins} ${mins === 1 ? 'minute' : 'minutes'} short of this week's goal.`,
    });
  } else {
    alerts.push({
      id: 'weekly-goal-met',
      kind: 'goal-met',
      title: 'Weekly Target Reached',
      message: `You've hit your ${weeklyGoal}-minute weekly goal with ${weeklyStats.surplusMinutes} extra ${weeklyStats.surplusMinutes === 1 ? 'minute' : 'minutes'}. Keep breaking up sitting time!`,
    });
  }

  return alerts;
}

/**
 * Summarizes the last 7 days for the dedicated Weekly Recap panel.
 */
export function computeWeeklyRecap(
  entries: ActivityEntry[],
  weeklyGoal: number,
  todayISO: string = getTodayLocalISO(),
): WeeklyRecapStats {
  const dashboard = computeWeeklyDashboardStats(entries, weeklyGoal, todayISO);
  const windowEntries = entries.filter(
    (entry) =>
      entry.date >= dashboard.windowStart &&
      entry.date <= dashboard.windowEnd &&
      entry.minutes > 0,
  );

  const mostActiveCategory =
    dashboard.categoryBreakdown.length > 0
      ? {
          activity: dashboard.categoryBreakdown[0].activity,
          minutes: dashboard.categoryBreakdown[0].minutes,
        }
      : null;

  const averageEnergy =
    windowEntries.length > 0
      ? Math.round(
          (windowEntries.reduce((sum, entry) => sum + entry.energy, 0) / windowEntries.length) *
            10,
        ) / 10
      : null;

  return {
    totalMinutes: dashboard.totalMinutes,
    activeDays: dashboard.activeDays,
    mostActiveCategory,
    averageEnergy,
    entryCount: windowEntries.length,
    completionPercent: dashboard.completionPercent,
    remainingMinutes: dashboard.remainingMinutes,
    surplusMinutes: dashboard.surplusMinutes,
  };
}

/**
 * Generates fictional student sample movement entries relative to today's local date.
 * Contains zero real personal data, passwords, or API keys.
 */
export function createSampleEntries(todayISO: string = getTodayLocalISO()): ActivityEntry[] {
  const now = Date.now();
  const specs: Array<{
    dayOffset: number;
    activity: string;
    minutes: number;
    energy: number;
    note: string;
  }> = [
    {
      dayOffset: 0,
      activity: 'Walking',
      minutes: 25,
      energy: 4,
      note: 'Brisk loop around the campus quad between afternoon lectures.',
    },
    {
      dayOffset: -1,
      activity: 'Strength/Home Workout',
      minutes: 20,
      energy: 5,
      note: 'Dorm bodyweight squats, push-ups, and planks after studying.',
    },
    {
      dayOffset: -2,
      activity: 'Cycling',
      minutes: 30,
      energy: 4,
      note: 'Biked the riverside path instead of taking the shuttle.',
    },
    {
      dayOffset: -3,
      activity: 'Active Break',
      minutes: 15,
      energy: 4,
      note: 'Standing stretch and stair climb during problem set break.',
    },
    {
      dayOffset: -4,
      activity: 'Sports',
      minutes: 40,
      energy: 5,
      note: 'Pickup badminton doubles at the student rec court.',
    },
    {
      dayOffset: -5,
      activity: 'Running',
      minutes: 20,
      energy: 4,
      note: 'Easy evening pace around the athletic track.',
    },
  ];

  return specs.map((item, idx) => ({
    id: `sample-${idx + 1}-${now}`,
    date: addDaysISO(todayISO, item.dayOffset),
    activity: item.activity,
    minutes: item.minutes,
    energy: item.energy,
    note: item.note,
    createdAt: now - idx * 60_000,
    updatedAt: now - idx * 60_000,
  }));
}
