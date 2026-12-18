import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Database,
  Flame,
  Target,
  Trash2,
} from 'lucide-react';
import {
  SmartAlert,
  StreakInfo,
  WeeklyDashboardStats,
} from '../types/fitness';
import { formatDisplayDate } from '../utils/dateUtils';

interface DashboardPanelProps {
  stats: WeeklyDashboardStats;
  weeklyGoal: number;
  alerts: SmartAlert[];
  streakInfo: StreakInfo;
  hasAnyEntries: boolean;
  onUpdateGoal: (newGoal: number) => void;
  onLoadSampleData: () => void;
  onClearAllData: () => void;
  onOpenGame: () => void;
}

export const DashboardPanel: React.FC<DashboardPanelProps> = ({
  stats,
  weeklyGoal,
  alerts,
  streakInfo,
  hasAnyEntries,
  onUpdateGoal,
  onLoadSampleData,
  onClearAllData,
  onOpenGame,
}) => {
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(weeklyGoal));
  const [goalError, setGoalError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(goalDraft);
    if (!Number.isFinite(parsed) || parsed < 10 || parsed > 2500) {
      setGoalError('Enter a weekly target between 10 and 2,500 minutes.');
      return;
    }
    onUpdateGoal(Math.round(parsed));
    setGoalError(null);
    setIsEditingGoal(false);
  };

  const maxDailyMinutes = Math.max(
    Math.ceil(weeklyGoal / 7),
    ...stats.dailyRhythm.map((d) => d.minutes),
    15,
  );

  return (
    <div className="space-y-6">
      {/* Smart Alerts (F6) */}
      <section aria-label="Smart activity prompts" className="space-y-3">
        {alerts.map((alert) => {
          const isInactivity = alert.kind === 'inactivity';
          const isGoalMet = alert.kind === 'goal-met';
          return (
            <div
              key={alert.id}
              className={`rounded-2xl border px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                isInactivity
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : isGoalMet
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-sky-50 border-sky-200 text-sky-950'
              }`}
            >
              <div className="flex items-start sm:items-center gap-3">
                {isGoalMet ? (
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5 sm:mt-0"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle
                    className={`w-5 h-5 shrink-0 mt-0.5 sm:mt-0 ${
                      isInactivity ? 'text-amber-600' : 'text-sky-600'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider opacity-80 block">
                    {alert.title}
                  </span>
                  <p className="text-sm sm:text-base font-semibold">{alert.message}</p>
                </div>
              </div>
              {isInactivity && (
                <button
                  type="button"
                  onClick={onOpenGame}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Play 60s Move Dash
                </button>
              )}
            </div>
          );
        })}
      </section>

      {/* Top 4-Column KPI Strip */}
      <section aria-label="Weekly summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <span className="text-xs font-semibold text-slate-500 block">Last 7 Days</span>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums font-display">
              {stats.totalMinutes}
            </span>
            <span className="text-sm font-medium text-slate-500">min</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {formatDisplayDate(stats.windowStart)} – {formatDisplayDate(stats.windowEnd)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <span className="text-xs font-semibold text-slate-500 block">Active Days</span>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums font-display">
              {stats.activeDays}
            </span>
            <span className="text-sm font-medium text-slate-500">/ 7 days</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {stats.activeDays === 7
              ? 'Moved every day this week'
              : `${7 - stats.activeDays} rest or unlogged days`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <span className="text-xs font-semibold text-slate-500 block">Movement Streak</span>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-extrabold text-orange-600 tabular-nums font-display">
              {streakInfo.currentStreak}
            </span>
            <span className="text-sm font-medium text-slate-500">
              {streakInfo.currentStreak === 1 ? 'day' : 'days'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Best streak: {streakInfo.longestStreak}{' '}
            {streakInfo.longestStreak === 1 ? 'day' : 'days'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <span className="text-xs font-semibold text-slate-500 block">Goal Progress</span>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-extrabold text-indigo-600 tabular-nums font-display">
              {stats.completionPercent}%
            </span>
            <span className="text-sm font-medium text-slate-500 tabular-nums">
              of {weeklyGoal}m
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.remainingMinutes > 0
              ? `${stats.remainingMinutes} min remaining`
              : `${stats.surplusMinutes} min beyond goal`}
          </p>
        </div>
      </section>

      {/* Weekly Goal Progress Bar & Editor (F5) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Target className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Weekly Active-Minutes Goal</h2>
              <p className="text-sm text-slate-600 tabular-nums">
                {stats.totalMinutes} of {weeklyGoal} minutes completed in the last 7 days
              </p>
            </div>
          </div>

          {!isEditingGoal ? (
            <button
              type="button"
              onClick={() => {
                setGoalDraft(String(weeklyGoal));
                setGoalError(null);
                setIsEditingGoal(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Adjust Weekly Goal
            </button>
          ) : (
            <form onSubmit={handleGoalSubmit} noValidate className="flex flex-wrap items-center gap-2">
              <label htmlFor="weekly-goal-input" className="sr-only">
                Weekly active minutes target
              </label>
              <input
                id="weekly-goal-input"
                type="number"
                min="10"
                max="2500"
                value={goalDraft}
                onChange={(e) => setGoalDraft(e.target.value)}
                className="w-28 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Save Goal
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditingGoal(false);
                  setGoalError(null);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-medium whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            </form>
          )}
        </div>

        {goalError && <p className="text-xs font-medium text-rose-600 mb-3">{goalError}</p>}

        {/* Progress Bar */}
        <div
          role="progressbar"
          aria-valuenow={stats.completionPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Weekly goal completion"
          className="w-full h-4 rounded-full bg-slate-100 overflow-hidden border border-slate-200/80"
        >
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${stats.completionPercent}%`,
              background:
                stats.completionPercent >= 100
                  ? 'linear-gradient(90deg, #10b981, #06b6d4)'
                  : 'linear-gradient(90deg, #4f46e5, #0ea5e9)',
            }}
          />
        </div>
        <div className="mt-2.5 flex items-center justify-between text-xs font-medium text-slate-600 tabular-nums">
          <span>0 min</span>
          <span>
            {stats.completionPercent}% complete · Target {weeklyGoal} min
          </span>
        </div>
      </section>

      {/* Charts Grid (F5: Minutes by Activity Type + 7-Day Daily Rhythm) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Minutes by Activity Type */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Minutes by Activity Type</h3>
              <p className="text-xs text-slate-500">Breakdown across the last 7 days</p>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {stats.categoryBreakdown.length}{' '}
              {stats.categoryBreakdown.length === 1 ? 'category' : 'categories'}
            </span>
          </div>

          {stats.categoryBreakdown.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl">
              <p className="text-sm font-medium text-slate-600">
                No movement logged in the last 7 days yet.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Log a session or load sample data to see your activity chart.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {stats.categoryBreakdown.map((item) => {
                const maxCat = stats.categoryBreakdown[0].minutes;
                const barWidth = Math.max(8, Math.round((item.minutes / maxCat) * 100));
                return (
                  <div key={item.activity}>
                    <div className="flex items-center justify-between text-sm mb-1.5 gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-slate-800 truncate">
                          {item.activity}
                        </span>
                      </div>
                      <span className="text-slate-600 font-mono text-xs tabular-nums shrink-0">
                        {item.minutes} min · {item.percentage}%
                      </span>
                    </div>
                    <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${barWidth}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 7-Day Daily Rhythm SVG Chart */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">7-Day Movement Rhythm</h3>
              <p className="text-xs text-slate-500">
                Daily minutes vs. {Math.round(weeklyGoal / 7)} min/day target pace
              </p>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 420 185"
              className="w-full h-44 select-none"
              role="img"
              aria-label="Bar chart of daily active minutes over the last 7 days"
            >
              {/* Daily pace reference line */}
              {(() => {
                const pace = weeklyGoal / 7;
                const paceY = 140 - Math.min(1, pace / maxDailyMinutes) * 112;
                return (
                  <g>
                    <line
                      x1="12"
                      y1={paceY}
                      x2="408"
                      y2={paceY}
                      stroke="#cbd5e1"
                      strokeWidth="1.5"
                      strokeDasharray="4 4"
                    />
                    <text
                      x="408"
                      y={Math.max(12, paceY - 5)}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      Pace {Math.round(pace)}m
                    </text>
                  </g>
                );
              })()}

              {stats.dailyRhythm.map((day, index) => {
                const colWidth = 56;
                const x = 18 + index * colWidth;
                const barW = 32;
                const barMaxH = 112;
                const barH = day.minutes > 0 ? Math.max(6, (day.minutes / maxDailyMinutes) * barMaxH) : 4;
                const y = 140 - barH;
                return (
                  <g key={day.date}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx="6"
                      fill={
                        day.minutes === 0
                          ? '#e2e8f0'
                          : day.isToday
                            ? '#4f46e5'
                            : '#0ea5e9'
                      }
                    />
                    {day.minutes > 0 && (
                      <text
                        x={x + barW / 2}
                        y={y - 6}
                        textAnchor="middle"
                        className="fill-slate-700 text-[11px] font-mono font-semibold"
                      >
                        {day.minutes}m
                      </text>
                    )}
                    <text
                      x={x + barW / 2}
                      y={160}
                      textAnchor="middle"
                      className={`text-[11px] font-semibold ${
                        day.isToday ? 'fill-indigo-600' : 'fill-slate-600'
                      }`}
                    >
                      {day.shortDay}
                    </text>
                    <text
                      x={x + barW / 2}
                      y={175}
                      textAnchor="middle"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {day.dayNumber}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      </div>

      {/* Streak Counter & Badges (Extra Feature) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Streak Counter &amp; Badges</h3>
              <p className="text-sm text-slate-600">
                {streakInfo.currentStreak > 0
                  ? `${streakInfo.currentStreak}-day streak active${streakInfo.loggedToday ? ' — today is locked in!' : ' — log movement today to extend it.'}`
                  : 'Log a movement session today to start a new daily streak.'}
              </p>
            </div>
          </div>
          <div className="text-xs font-semibold text-slate-500 tabular-nums">
            {streakInfo.badges.filter((b) => b.earned).length} / {streakInfo.badges.length} badges earned
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {streakInfo.badges.map((badge) => (
            <div
              key={badge.id}
              className={`rounded-xl border p-4 transition-colors ${
                badge.earned
                  ? 'bg-slate-50/70 border-slate-300'
                  : 'bg-white border-slate-200 opacity-75'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                  style={{
                    backgroundColor: badge.earned ? badge.accentColor : '#cbd5e1',
                  }}
                >
                  <Award className="w-5 h-5" aria-hidden="true" />
                </div>
                <span
                  className={`text-xs font-bold tabular-nums ${
                    badge.earned ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {badge.progressLabel}
                </span>
              </div>
              <h4 className="text-sm font-bold text-slate-900">{badge.title}</h4>
              <p className="text-xs text-slate-600 mt-0.5">{badge.requirement}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Fictional Sample Data & Storage Toolbar */}
      <section className="bg-slate-100/80 border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <Database className="w-5 h-5 text-slate-500 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-slate-800">Local Browser Storage &amp; Demo Data</p>
            <p className="text-xs text-slate-600">
              All activity logs stay in this browser via localStorage. Load fictional student data to test charts or clear anytime.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onLoadSampleData}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Load Sample Data
          </button>

          {hasAnyEntries && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs sm:text-sm font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              Clear All
            </button>
          )}

          {confirmClear && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearAllData();
                  setConfirmClear(false);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
