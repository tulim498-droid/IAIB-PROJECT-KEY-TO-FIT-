import { ActivityEntry, GameStats, HeartRateReading } from '../types/fitness';

const KEYS = {
  ENTRIES: 'keytofit_activity_entries_v1',
  GOAL: 'keytofit_weekly_goal_v1',
  HEART_RATE: 'keytofit_pulse_readings_v1',
  GAME_STATS: 'keytofit_game_stats_v1',
} as const;

export const DEFAULT_WEEKLY_GOAL = 180;

export function loadEntries(): ActivityEntry[] {
  try {
    const raw = localStorage.getItem(KEYS.ENTRIES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ActivityEntry =>
        item &&
        typeof item.id === 'string' &&
        typeof item.date === 'string' &&
        typeof item.activity === 'string' &&
        typeof item.minutes === 'number' &&
        item.minutes > 0 &&
        typeof item.energy === 'number',
    );
  } catch {
    return [];
  }
}

export function saveEntries(entries: ActivityEntry[]): void {
  try {
    localStorage.setItem(KEYS.ENTRIES, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadWeeklyGoal(): number {
  try {
    const raw = localStorage.getItem(KEYS.GOAL);
    if (!raw) return DEFAULT_WEEKLY_GOAL;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 2500) {
      return Math.round(parsed);
    }
    return DEFAULT_WEEKLY_GOAL;
  } catch {
    return DEFAULT_WEEKLY_GOAL;
  }
}

export function saveWeeklyGoal(goal: number): void {
  try {
    localStorage.setItem(KEYS.GOAL, String(Math.round(goal)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadPulseReadings(): HeartRateReading[] {
  try {
    const raw = localStorage.getItem(KEYS.HEART_RATE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is HeartRateReading =>
        item &&
        typeof item.id === 'string' &&
        typeof item.bpm === 'number' &&
        typeof item.timestamp === 'number',
    );
  } catch {
    return [];
  }
}

export function savePulseReadings(readings: HeartRateReading[]): void {
  try {
    localStorage.setItem(KEYS.HEART_RATE, JSON.stringify(readings.slice(0, 30)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

const DEFAULT_GAME_STATS: GameStats = {
  highScore: 0,
  bestCombo: 0,
  keysCollected: 0,
  roundsPlayed: 0,
};

export function loadGameStats(): GameStats {
  try {
    const raw = localStorage.getItem(KEYS.GAME_STATS);
    if (!raw) return DEFAULT_GAME_STATS;
    const parsed = JSON.parse(raw);
    return {
      highScore: Number(parsed?.highScore) || 0,
      bestCombo: Number(parsed?.bestCombo) || 0,
      keysCollected: Number(parsed?.keysCollected) || 0,
      roundsPlayed: Number(parsed?.roundsPlayed) || 0,
    };
  } catch {
    return DEFAULT_GAME_STATS;
  }
}

export function saveGameStats(stats: GameStats): void {
  try {
    localStorage.setItem(KEYS.GAME_STATS, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
