/**
 * Core domain types for Key To Fit (FitStreak activity tracker, optical pulse monitor, and arcade game).
 */

export const PRESET_ACTIVITIES = [
  'Walking',
  'Cycling',
  'Sports',
  'Running',
  'Strength/Home Workout',
  'Stretching/Yoga',
  'Active Break',
] as const;

export type PresetActivity = (typeof PRESET_ACTIVITIES)[number];

export interface ActivityEntry {
  id: string;
  date: string; // Local calendar date YYYY-MM-DD
  activity: string;
  minutes: number;
  energy: number; // 1 to 5 scale
  note: string;
  createdAt: number;
  updatedAt: number;
}

export interface ActivityFormInput {
  date: string;
  activity: string;
  minutes: string;
  energy: string;
  note: string;
}

export interface ActivityValidationErrors {
  date?: string;
  activity?: string;
  minutes?: string;
  energy?: string;
  note?: string;
}

export interface CategoryBreakdownItem {
  activity: string;
  minutes: number;
  count: number;
  percentage: number;
  color: string;
}

export interface DailyRhythmPoint {
  date: string;
  shortDay: string;
  dayNumber: string;
  minutes: number;
  isToday: boolean;
}

export interface WeeklyDashboardStats {
  windowStart: string;
  windowEnd: string;
  totalMinutes: number;
  activeDays: number;
  completionPercent: number;
  remainingMinutes: number;
  surplusMinutes: number;
  categoryBreakdown: CategoryBreakdownItem[];
  dailyRhythm: DailyRhythmPoint[];
}

export interface WeeklyRecapStats {
  totalMinutes: number;
  activeDays: number;
  mostActiveCategory: { activity: string; minutes: number } | null;
  averageEnergy: number | null;
  entryCount: number;
  completionPercent: number;
  remainingMinutes: number;
  surplusMinutes: number;
}

export interface BadgeStatus {
  id: 'first-log' | 'streak-3' | 'streak-7' | 'goal-crusher';
  title: string;
  requirement: string;
  earned: boolean;
  progressLabel: string;
  accentColor: string;
}

export interface StreakInfo {
  currentStreak: number;
  longestStreak: number;
  loggedToday: boolean;
  badges: BadgeStatus[];
}

export interface SmartAlert {
  id: string;
  kind: 'inactivity' | 'shortfall' | 'goal-met';
  title: string;
  message: string;
}

export interface HeartRateReading {
  id: string;
  bpm: number;
  confidence: number;
  method: 'camera-ppg' | 'tap-tempo';
  contextLabel: string;
  timestamp: number;
}

export interface GameStats {
  highScore: number;
  bestCombo: number;
  keysCollected: number;
  roundsPlayed: number;
}

export type AppView = 'dashboard' | 'history' | 'game' | 'pulse' | 'recap';
