import React, { useEffect, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import {
  ActivityEntry,
  ActivityFormInput,
  ActivityValidationErrors,
  PRESET_ACTIVITIES,
} from '../types/fitness';
import { getTodayLocalISO } from '../utils/dateUtils';
import { validateActivityForm } from '../utils/fitMetrics';

interface ActivityFormProps {
  editingEntry: ActivityEntry | null;
  prefillSignal: {
    id: number;
    activity?: string;
    minutes?: number;
    note?: string;
  } | null;
  onSave: (payload: {
    id?: string;
    date: string;
    activity: string;
    minutes: number;
    energy: number;
    note: string;
  }) => void;
  onCancelEdit: () => void;
}

const ENERGY_LABELS: Record<number, string> = {
  1: '1 · Low',
  2: '2 · Mild',
  3: '3 · Steady',
  4: '4 · Fresh',
  5: '5 · Charged',
};

export const ActivityForm: React.FC<ActivityFormProps> = ({
  editingEntry,
  prefillSignal,
  onSave,
  onCancelEdit,
}) => {
  const todayISO = getTodayLocalISO();

  const [isCustomActivity, setIsCustomActivity] = useState(false);
  const [form, setForm] = useState<ActivityFormInput>({
    date: todayISO,
    activity: PRESET_ACTIVITIES[0],
    minutes: '20',
    energy: '4',
    note: '',
  });
  const [errors, setErrors] = useState<ActivityValidationErrors>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (editingEntry) {
      const isPreset = (PRESET_ACTIVITIES as readonly string[]).includes(editingEntry.activity);
      setIsCustomActivity(!isPreset);
      setForm({
        date: editingEntry.date,
        activity: editingEntry.activity,
        minutes: String(editingEntry.minutes),
        energy: String(editingEntry.energy),
        note: editingEntry.note,
      });
      setErrors({});
    }
  }, [editingEntry]);

  useEffect(() => {
    if (prefillSignal) {
      const incomingActivity = prefillSignal.activity ?? PRESET_ACTIVITIES[0];
      const isPreset = (PRESET_ACTIVITIES as readonly string[]).includes(incomingActivity);
      setIsCustomActivity(!isPreset);
      setForm((prev) => ({
        ...prev,
        date: getTodayLocalISO(),
        activity: incomingActivity,
        minutes:
          prefillSignal.minutes !== undefined
            ? String(Math.max(1, prefillSignal.minutes))
            : prev.minutes,
        note: prefillSignal.note !== undefined ? prefillSignal.note : prev.note,
      }));
      setErrors({});
      setSavedNotice('Timer minutes loaded into the form. Review and save when ready.');
    }
  }, [prefillSignal]);

  useEffect(() => {
    if (!savedNotice) return;
    const timer = window.setTimeout(() => setSavedNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [savedNotice]);

  const handleSelectChange = (value: string) => {
    if (value === '__custom__') {
      setIsCustomActivity(true);
      setForm((prev) => ({ ...prev, activity: '' }));
    } else {
      setIsCustomActivity(false);
      setForm((prev) => ({ ...prev, activity: value }));
    }
    if (errors.activity) setErrors((prev) => ({ ...prev, activity: undefined }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateActivityForm(form, getTodayLocalISO());
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    onSave({
      id: editingEntry?.id,
      date: form.date.trim(),
      activity: form.activity.trim(),
      minutes: Math.round(Number(form.minutes) * 10) / 10,
      energy: Number(form.energy),
      note: form.note.trim(),
    });

    setErrors({});
    if (!editingEntry) {
      setForm({
        date: getTodayLocalISO(),
        activity: form.activity.trim(),
        minutes: '20',
        energy: '4',
        note: '',
      });
      setIsCustomActivity(
        !(PRESET_ACTIVITIES as readonly string[]).includes(form.activity.trim()),
      );
      setSavedNotice('Movement logged to your local history.');
    }
  };

  const handleCancel = () => {
    setErrors({});
    setIsCustomActivity(false);
    setForm({
      date: getTodayLocalISO(),
      activity: PRESET_ACTIVITIES[0],
      minutes: '20',
      energy: '4',
      note: '',
    });
    onCancelEdit();
  };

  return (
    <section
      aria-labelledby="activity-form-heading"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <h2 id="activity-form-heading" className="text-xl font-bold text-slate-900">
            {editingEntry ? 'Edit Movement Entry' : 'Log Movement'}
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Record any break from sitting. Everything saves directly in your browser.
          </p>
        </div>
        {editingEntry && (
          <button
            type="button"
            onClick={handleCancel}
            className="min-h-[44px] px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            Cancel
          </button>
        )}
      </div>

      {savedNotice && (
        <div
          role="status"
          className="mb-4 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-medium flex items-center gap-2 animate-pop-in"
        >
          <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>{savedNotice}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Date */}
          <div>
            <label htmlFor="entry-date" className="block text-sm font-semibold text-slate-800 mb-1.5">
              Date
            </label>
            <input
              id="entry-date"
              type="date"
              max={todayISO}
              value={form.date}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, date: e.target.value }));
                if (errors.date) setErrors((prev) => ({ ...prev, date: undefined }));
              }}
              aria-invalid={Boolean(errors.date)}
              aria-describedby={errors.date ? 'entry-date-error' : undefined}
              className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                errors.date ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
              }`}
            />
            {errors.date && (
              <p id="entry-date-error" className="mt-1.5 text-xs font-medium text-rose-600">
                {errors.date}
              </p>
            )}
          </div>

          {/* Minutes */}
          <div>
            <label
              htmlFor="entry-minutes"
              className="block text-sm font-semibold text-slate-800 mb-1.5"
            >
              Minutes
            </label>
            <div className="flex items-center gap-2">
              <input
                id="entry-minutes"
                type="number"
                inputMode="decimal"
                min="1"
                max="1440"
                step="any"
                placeholder="e.g. 25"
                value={form.minutes}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, minutes: e.target.value }));
                  if (errors.minutes) setErrors((prev) => ({ ...prev, minutes: undefined }));
                }}
                aria-invalid={Boolean(errors.minutes)}
                aria-describedby={errors.minutes ? 'entry-minutes-error' : undefined}
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-sm text-slate-900 tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  errors.minutes ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                }`}
              />
              <div className="flex items-center gap-1 shrink-0">
                {[10, 20, 30].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, minutes: String(preset) }));
                      if (errors.minutes) setErrors((prev) => ({ ...prev, minutes: undefined }));
                    }}
                    className="min-h-[44px] px-2.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors tabular-nums whitespace-nowrap shrink-0"
                  >
                    {preset}m
                  </button>
                ))}
              </div>
            </div>
            {errors.minutes && (
              <p id="entry-minutes-error" className="mt-1.5 text-xs font-medium text-rose-600">
                {errors.minutes}
              </p>
            )}
          </div>
        </div>

        {/* Activity */}
        <div>
          <label
            htmlFor="entry-activity-select"
            className="block text-sm font-semibold text-slate-800 mb-1.5"
          >
            Activity
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              id="entry-activity-select"
              value={isCustomActivity ? '__custom__' : form.activity}
              onChange={(e) => handleSelectChange(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {PRESET_ACTIVITIES.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
              <option value="__custom__">Other (Custom activity)</option>
            </select>

            {isCustomActivity && (
              <input
                id="entry-activity-custom"
                type="text"
                placeholder="Type activity name (e.g. Stairs, Dance)"
                value={form.activity}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, activity: e.target.value }));
                  if (errors.activity) setErrors((prev) => ({ ...prev, activity: undefined }));
                }}
                aria-invalid={Boolean(errors.activity)}
                aria-describedby={errors.activity ? 'entry-activity-error' : undefined}
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  errors.activity ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                }`}
              />
            )}
          </div>
          {errors.activity && (
            <p id="entry-activity-error" className="mt-1.5 text-xs font-medium text-rose-600">
              {errors.activity}
            </p>
          )}
        </div>

        {/* Energy After (1–5 scale) */}
        <div>
          <span className="block text-sm font-semibold text-slate-800 mb-1.5">
            Energy After (1 to 5)
          </span>
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2" role="radiogroup" aria-label="Energy after activity">
            {[1, 2, 3, 4, 5].map((level) => {
              const selected = Number(form.energy) === level;
              return (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setForm((prev) => ({ ...prev, energy: String(level) }));
                    if (errors.energy) setErrors((prev) => ({ ...prev, energy: undefined }));
                  }}
                  className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
                    selected
                      ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="sm:hidden tabular-nums">{level}</span>
                  <span className="hidden sm:inline tabular-nums">{ENERGY_LABELS[level]}</span>
                </button>
              );
            })}
          </div>
          {errors.energy && (
            <p className="mt-1.5 text-xs font-medium text-rose-600">{errors.energy}</p>
          )}
        </div>

        {/* Note */}
        <div>
          <label htmlFor="entry-note" className="block text-sm font-semibold text-slate-800 mb-1.5">
            Note <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <input
            id="entry-note"
            type="text"
            maxLength={240}
            placeholder="e.g. Walked after morning lecture, felt much more focused"
            value={form.note}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, note: e.target.value }));
              if (errors.note) setErrors((prev) => ({ ...prev, note: undefined }));
            }}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {errors.note && <p className="mt-1.5 text-xs font-medium text-rose-600">{errors.note}</p>}
        </div>

        <div className="pt-1 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="min-h-[46px] px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white text-sm font-semibold transition-all flex items-center justify-center gap-2 whitespace-nowrap shrink-0 shadow-sm"
          >
            {editingEntry ? (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                Save Changes
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add Activity Entry
              </>
            )}
          </button>
          {editingEntry && (
            <button
              type="button"
              onClick={handleCancel}
              className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Discard Edit
            </button>
          )}
        </div>
      </form>
    </section>
  );
};
