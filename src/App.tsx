import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Gamepad2,
  HeartPulse,
  ListChecks,
} from 'lucide-react';
import { ActivityForm } from './components/ActivityForm';
import { DashboardPanel } from './components/DashboardPanel';
import { HeartRateMonitor } from './components/HeartRateMonitor';
import { HistoryPanel } from './components/HistoryPanel';
import { KeyToFitGame } from './components/KeyToFitGame';
import { WeeklyRecapPanel } from './components/WeeklyRecapPanel';
import { WorkoutTimer } from './components/WorkoutTimer';
import {
  ActivityEntry,
  AppView,
  GameStats,
  HeartRateReading,
} from './types/fitness';
import { getTodayLocalISO } from './utils/dateUtils';
import {
  computeSmartAlerts,
  computeStreakAndBadges,
  computeWeeklyDashboardStats,
  computeWeeklyRecap,
  createSampleEntries,
} from './utils/fitMetrics';
import {
  loadEntries,
  loadGameStats,
  loadPulseReadings,
  loadWeeklyGoal,
  saveEntries,
  saveGameStats,
  savePulseReadings,
  saveWeeklyGoal,
} from './utils/storage';

const NAV_ITEMS: Array<{ id: AppView; label: string; shortLabel: string }> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home' },
  { id: 'history', label: 'Log & History', shortLabel: 'Log' },
  { id: 'game', label: 'Key Arcade', shortLabel: 'Arcade' },
  { id: 'pulse', label: 'Heart Rate', shortLabel: 'Pulse' },
  { id: 'recap', label: 'Weekly Recap', shortLabel: 'Recap' },
];

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [entries, setEntries] = useState<ActivityEntry[]>(() => loadEntries());
  const [weeklyGoal, setWeeklyGoal] = useState<number>(() => loadWeeklyGoal());
  const [pulseReadings, setPulseReadings] = useState<HeartRateReading[]>(() =>
    loadPulseReadings(),
  );
  const [gameStats, setGameStats] = useState<GameStats>(() => loadGameStats());

  const [editingEntry, setEditingEntry] = useState<ActivityEntry | null>(null);
  const [prefillSignal, setPrefillSignal] = useState<{
    id: number;
    activity?: string;
    minutes?: number;
    note?: string;
  } | null>(null);

  const formAnchorRef = useRef<HTMLDivElement | null>(null);

  // Sync local calendar day dynamically if browser stays open past midnight
  const [todayISO, setTodayISO] = useState<string>(() => getTodayLocalISO());
  useEffect(() => {
    const interval = window.setInterval(() => {
      const current = getTodayLocalISO();
      setTodayISO((prev) => (prev === current ? prev : current));
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  // Persist changes to localStorage automatically
  useEffect(() => {
    saveEntries(entries);
  }, [entries]);

  useEffect(() => {
    saveWeeklyGoal(weeklyGoal);
  }, [weeklyGoal]);

  useEffect(() => {
    savePulseReadings(pulseReadings);
  }, [pulseReadings]);

  useEffect(() => {
    saveGameStats(gameStats);
  }, [gameStats]);

  // Derived reactive FitStreak analytics
  const dashboardStats = useMemo(
    () => computeWeeklyDashboardStats(entries, weeklyGoal, todayISO),
    [entries, weeklyGoal, todayISO],
  );

  const streakInfo = useMemo(
    () => computeStreakAndBadges(entries, weeklyGoal, todayISO),
    [entries, weeklyGoal, todayISO],
  );

  const smartAlerts = useMemo(
    () => computeSmartAlerts(entries, weeklyGoal, todayISO),
    [entries, weeklyGoal, todayISO],
  );

  const weeklyRecap = useMemo(
    () => computeWeeklyRecap(entries, weeklyGoal, todayISO),
    [entries, weeklyGoal, todayISO],
  );

  const scrollToForm = useCallback(() => {
    window.setTimeout(() => {
      formAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, []);

  const handleOpenLogForm = () => {
    setActiveView('history');
    scrollToForm();
  };

  const handleSaveEntry = (payload: {
    id?: string;
    date: string;
    activity: string;
    minutes: number;
    energy: number;
    note: string;
  }) => {
    const now = Date.now();
    if (payload.id) {
      setEntries((prev) =>
        prev.map((item) =>
          item.id === payload.id
            ? {
                ...item,
                date: payload.date,
                activity: payload.activity,
                minutes: payload.minutes,
                energy: payload.energy,
                note: payload.note,
                updatedAt: now,
              }
            : item,
        ),
      );
      setEditingEntry(null);
    } else {
      const newEntry: ActivityEntry = {
        id: `act-${now}-${Math.random().toString(36).slice(2, 7)}`,
        date: payload.date,
        activity: payload.activity,
        minutes: payload.minutes,
        energy: payload.energy,
        note: payload.note,
        createdAt: now,
        updatedAt: now,
      };
      setEntries((prev) => [newEntry, ...prev]);
    }
  };

  const handleEditEntry = (entry: ActivityEntry) => {
    setEditingEntry(entry);
    setActiveView('history');
    scrollToForm();
  };

  const handleDeleteEntry = (id: string) => {
    setEntries((prev) => prev.filter((item) => item.id !== id));
    if (editingEntry?.id === id) {
      setEditingEntry(null);
    }
  };

  const handleSendTimerToForm = (minutes: number, activity: string, note: string) => {
    setEditingEntry(null);
    setPrefillSignal({
      id: Date.now(),
      minutes,
      activity,
      note,
    });
    setActiveView('history');
    scrollToForm();
  };

  const handleLoadSampleData = () => {
    setEditingEntry(null);
    setEntries(createSampleEntries(getTodayLocalISO()));
  };

  const handleClearAllData = () => {
    setEditingEntry(null);
    setEntries([]);
  };

  const handleRecordGameRound = useCallback(
    (roundScore: number, maxCombo: number, keysEarned: number) => {
      setGameStats((prev) => ({
        highScore: Math.max(prev.highScore, roundScore),
        bestCombo: Math.max(prev.bestCombo, maxCombo),
        keysCollected: prev.keysCollected + keysEarned,
        roundsPlayed: prev.roundsPlayed + 1,
      }));
    },
    [],
  );

  const handleLogGameBreak = useCallback((minutes: number, note: string) => {
    const now = Date.now();
    const newEntry: ActivityEntry = {
      id: `arcade-${now}`,
      date: getTodayLocalISO(),
      activity: 'Active Break',
      minutes,
      energy: 4,
      note,
      createdAt: now,
      updatedAt: now,
    };
    setEntries((prev) => [newEntry, ...prev]);
  }, []);

  const handleSavePulse = (reading: HeartRateReading) => {
    setPulseReadings((prev) => [reading, ...prev]);
  };

  const handleDeletePulse = (id: string) => {
    setPulseReadings((prev) => prev.filter((r) => r.id !== id));
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 pb-20 md:pb-0">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="relative md:sticky md:top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
          >
            Key To Fit
          </button>

          {/* Zone 2: 5 concise single-line text navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-semibold"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-indigo-600 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleOpenLogForm}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Log Movement
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeView === 'dashboard' && (
          <div className="space-y-6">
            {/* Editorial Section Header */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight text-balance">
                  Turn sitting time into consistent daily movement
                </h1>
                <p className="text-sm sm:text-base text-slate-600 mt-1.5 max-w-2xl">
                  Track your FitStreak weekly target, earn daily movement badges, time active breaks, check your pulse, or play Key To Fit.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveView('game')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Open Key Arcade
                </button>
              </div>
            </div>

            <DashboardPanel
              stats={dashboardStats}
              weeklyGoal={weeklyGoal}
              alerts={smartAlerts}
              streakInfo={streakInfo}
              hasAnyEntries={entries.length > 0}
              onUpdateGoal={setWeeklyGoal}
              onLoadSampleData={handleLoadSampleData}
              onClearAllData={handleClearAllData}
              onOpenGame={() => setActiveView('game')}
            />
          </div>
        )}

        {activeView === 'history' && (
          <div className="space-y-6">
            <div ref={formAnchorRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7">
                <ActivityForm
                  editingEntry={editingEntry}
                  prefillSignal={prefillSignal}
                  onSave={handleSaveEntry}
                  onCancelEdit={() => setEditingEntry(null)}
                />
              </div>
              <div className="lg:col-span-5 flex flex-col">
                <div className="flex-1 flex flex-col [&>section]:flex-1">
                  <WorkoutTimer onSendToForm={handleSendTimerToForm} />
                </div>
              </div>
            </div>

            <HistoryPanel
              entries={entries}
              onEditEntry={handleEditEntry}
              onDeleteEntry={handleDeleteEntry}
              onLoadSampleData={handleLoadSampleData}
            />
          </div>
        )}

        {activeView === 'game' && (
          <KeyToFitGame
            gameStats={gameStats}
            onRecordRoundStats={handleRecordGameRound}
            onLogActiveBreak={handleLogGameBreak}
          />
        )}

        {activeView === 'pulse' && (
          <HeartRateMonitor
            readings={pulseReadings}
            onSaveReading={handleSavePulse}
            onDeleteReading={handleDeletePulse}
          />
        )}

        {activeView === 'recap' && (
          <WeeklyRecapPanel
            recap={weeklyRecap}
            dashboard={dashboardStats}
            weeklyGoal={weeklyGoal}
            onJumpToLog={handleOpenLogForm}
          />
        )}
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden md:block border-t border-slate-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between text-xs text-slate-500">
          <span>Key To Fit · FitStreak Student Movement Studio</span>
          <span>Saved locally in your browser · General activity &amp; movement tracking only</span>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Thumb Navigation (<= 60px, well within 15% mobile sticky cap) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 h-[58px] bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeView === item.id;
          const Icon =
            item.id === 'dashboard'
              ? Activity
              : item.id === 'history'
                ? ListChecks
                : item.id === 'game'
                  ? Gamepad2
                  : item.id === 'pulse'
                    ? HeartPulse
                    : BarChart3;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center transition-colors ${
                active ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[10px] font-semibold mt-0.5 whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
