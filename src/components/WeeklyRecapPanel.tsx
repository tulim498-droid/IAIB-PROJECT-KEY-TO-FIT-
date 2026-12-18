import React from 'react';
import { CalendarDays, Gauge, Sparkles, Trophy, Zap } from 'lucide-react';
import { WeeklyDashboardStats, WeeklyRecapStats } from '../types/fitness';
import { formatDisplayDate } from '../utils/dateUtils';

interface WeeklyRecapPanelProps {
  recap: WeeklyRecapStats;
  dashboard: WeeklyDashboardStats;
  weeklyGoal: number;
  onJumpToLog: () => void;
}

export const WeeklyRecapPanel: React.FC<WeeklyRecapPanelProps> = ({
  recap,
  dashboard,
  weeklyGoal,
  onJumpToLog,
}) => {
  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
          <div>
            <p className="text-xs font-semibold text-indigo-600 uppercase tracking-wider">
              7-Day Summary Window
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
              Your Weekly Movement Recap
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {formatDisplayDate(dashboard.windowStart)} through{' '}
              {formatDisplayDate(dashboard.windowEnd)} ({recap.entryCount}{' '}
              {recap.entryCount === 1 ? 'session' : 'sessions'} logged)
            </p>
          </div>
          <button
            type="button"
            onClick={onJumpToLog}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Log Another Session
          </button>
        </div>

        {/* 5 Core Weekly Recap Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
          <div className="p-5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2 text-slate-600 text-xs font-semibold">
              <Gauge className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              Total Minutes (Last 7 Days)
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900 tabular-nums font-display">
              {recap.totalMinutes} min
            </p>
            <p className="text-xs text-slate-600 mt-1 tabular-nums">
              Daily average: {Math.round((recap.totalMinutes / 7) * 10) / 10} min/day
            </p>
          </div>

          <div className="p-5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2 text-slate-600 text-xs font-semibold">
              <CalendarDays className="w-4 h-4 text-sky-600" aria-hidden="true" />
              Active Days
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900 tabular-nums font-display">
              {recap.activeDays} / 7
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {recap.activeDays >= 5
                ? 'Strong daily consistency this week'
                : 'Aim to add short 10-minute breaks on quieter days'}
            </p>
          </div>

          <div className="p-5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2 text-slate-600 text-xs font-semibold">
              <Trophy className="w-4 h-4 text-amber-600" aria-hidden="true" />
              Most Active Category
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900 truncate font-display">
              {recap.mostActiveCategory ? recap.mostActiveCategory.activity : 'None yet'}
            </p>
            <p className="text-xs text-slate-600 mt-1 tabular-nums">
              {recap.mostActiveCategory
                ? `${recap.mostActiveCategory.minutes} minutes in this category`
                : 'Log a session to highlight your top movement'}
            </p>
          </div>

          <div className="p-5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2 text-slate-600 text-xs font-semibold">
              <Zap className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              Average Post-Activity Energy
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900 tabular-nums font-display">
              {recap.averageEnergy !== null ? `${recap.averageEnergy} / 5` : '—'}
            </p>
            <div className="mt-2 flex items-center gap-1" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((step) => (
                <span
                  key={step}
                  className={`h-2 flex-1 rounded-full ${
                    recap.averageEnergy !== null && step <= Math.round(recap.averageEnergy)
                      ? 'bg-emerald-500'
                      : 'bg-slate-200'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2">
            <div className="flex items-center gap-2 text-slate-600 text-xs font-semibold">
              <Sparkles className="w-4 h-4 text-violet-600" aria-hidden="true" />
              Goal Proximity ({weeklyGoal} min target)
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-extrabold text-indigo-600 tabular-nums font-display">
                {recap.completionPercent}%
              </span>
              <span className="text-sm font-semibold text-slate-700 tabular-nums">
                {recap.remainingMinutes > 0
                  ? `${recap.remainingMinutes} minutes short of this week's target`
                  : `Target met! ${recap.surplusMinutes} minutes above target`}
              </span>
            </div>
            <div className="mt-3 w-full h-3 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${recap.completionPercent}%`,
                  background:
                    recap.completionPercent >= 100
                      ? 'linear-gradient(90deg, #10b981, #0ea5e9)'
                      : 'linear-gradient(90deg, #6366f1, #ec4899)',
                }}
              />
            </div>
          </div>
        </div>

        {/* Day-by-Day Breakdown Table */}
        <div className="mt-6 pt-6 border-t border-slate-200">
          <h3 className="text-base font-bold text-slate-900 mb-3">7-Day Daily Breakdown</h3>
          <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
            {dashboard.dailyRhythm.map((day) => (
              <div
                key={day.date}
                className={`rounded-xl border p-3 text-center ${
                  day.isToday
                    ? 'border-indigo-300 bg-indigo-50/50'
                    : day.minutes > 0
                      ? 'border-slate-200 bg-white'
                      : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <span className="text-xs font-semibold text-slate-600 block">
                  {day.shortDay} {day.dayNumber}
                </span>
                <span
                  className={`mt-1 block text-lg font-extrabold tabular-nums font-display ${
                    day.minutes > 0 ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  {day.minutes}m
                </span>
                <span className="text-[11px] text-slate-500 block mt-0.5">
                  {day.isToday ? 'Today' : day.minutes > 0 ? 'Active' : 'No log'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
