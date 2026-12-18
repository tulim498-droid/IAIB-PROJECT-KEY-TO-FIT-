import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { PRESET_ACTIVITIES } from '../types/fitness';

interface WorkoutTimerProps {
  onSendToForm: (minutes: number, activity: string, note: string) => void;
}

export const WorkoutTimer: React.FC<WorkoutTimerProps> = ({ onSendToForm }) => {
  const [isRunning, setIsRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [selectedActivity, setSelectedActivity] = useState<string>(PRESET_ACTIVITIES[0]);
  const lastTickRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isRunning) {
      lastTickRef.current = null;
      return;
    }

    lastTickRef.current = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      if (lastTickRef.current !== null) {
        const delta = now - lastTickRef.current;
        setElapsedMs((prev) => prev + delta);
      }
      lastTickRef.current = now;
    }, 100);

    return () => window.clearInterval(interval);
  }, [isRunning]);

  const totalSeconds = Math.floor(elapsedMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const formattedClock =
    hours > 0
      ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  // Seconds ring progress (0..60s per minute loop)
  const ringProgress = (totalSeconds % 60) / 60;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - ringProgress);

  const exportMinutes = totalSeconds > 0 ? Math.max(1, Math.round(elapsedMs / 60000)) : 0;

  const handleReset = () => {
    setIsRunning(false);
    setElapsedMs(0);
  };

  const handleSend = () => {
    if (totalSeconds <= 0) return;
    setIsRunning(false);
    const exactMin = Math.max(1, Math.round((elapsedMs / 60000) * 10) / 10);
    onSendToForm(
      exactMin,
      selectedActivity,
      `Timed ${formattedClock} session via Workout Timer.`,
    );
  };

  return (
    <section
      aria-labelledby="workout-timer-heading"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between"
    >
      <div>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Timer className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="workout-timer-heading" className="text-lg font-bold text-slate-900">
              Workout Timer
            </h2>
            <p className="text-xs text-slate-600">
              Time a walk, stretch, or workout and send minutes straight to your log.
            </p>
          </div>
        </div>

        {/* Visual Ring + Stopwatch Readout */}
        <div className="py-4 flex flex-col items-center justify-center">
          <div className="relative w-36 h-36 flex items-center justify-center">
            <svg className="w-36 h-36 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="8"
              />
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={isRunning ? '#0ea5e9' : '#6366f1'}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-150"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {formattedClock}
              </span>
              <span className="text-[11px] font-semibold text-slate-500 mt-0.5">
                {isRunning ? 'Running' : totalSeconds > 0 ? 'Paused' : 'Ready'}
              </span>
            </div>
          </div>
        </div>

        {/* Activity Preset for Timer */}
        <div className="mt-2">
          <label htmlFor="timer-activity" className="block text-xs font-semibold text-slate-600 mb-1">
            Activity Type for Timer
          </label>
          <select
            id="timer-activity"
            value={selectedActivity}
            onChange={(e) => setSelectedActivity(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {PRESET_ACTIVITIES.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Controls */}
      <div className="mt-5 space-y-2.5">
        <div className="grid grid-cols-3 gap-2">
          {!isRunning ? (
            <button
              type="button"
              onClick={() => setIsRunning(true)}
              className="col-span-2 min-h-[46px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              {totalSeconds > 0 ? 'Resume' : 'Start'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsRunning(false)}
              className="col-span-2 min-h-[46px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Pause className="w-4 h-4" aria-hidden="true" />
              Pause
            </button>
          )}

          <button
            type="button"
            onClick={handleReset}
            disabled={totalSeconds === 0 && !isRunning}
            className="min-h-[46px] px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 disabled:opacity-45 disabled:pointer-events-none text-slate-700 text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Reset
          </button>
        </div>

        <button
          type="button"
          onClick={handleSend}
          disabled={totalSeconds === 0}
          className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <span>
            {totalSeconds > 0
              ? `Send ${exportMinutes} min to Activity Form`
              : 'Start timer to log elapsed minutes'}
          </span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
};
