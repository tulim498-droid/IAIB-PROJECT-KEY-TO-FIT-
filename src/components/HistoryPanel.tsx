import React, { useMemo, useState } from 'react';
import { Pencil, RotateCcw, Search, Trash2 } from 'lucide-react';
import { ActivityEntry, PRESET_ACTIVITIES } from '../types/fitness';
import { formatDisplayDate } from '../utils/dateUtils';
import { getActivityColor, sortEntriesNewestFirst } from '../utils/fitMetrics';

interface HistoryPanelProps {
  entries: ActivityEntry[];
  onEditEntry: (entry: ActivityEntry) => void;
  onDeleteEntry: (id: string) => void;
  onLoadSampleData: () => void;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  entries,
  onEditEntry,
  onDeleteEntry,
  onLoadSampleData,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activityFilter, setActivityFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const availableActivities = useMemo(() => {
    const set = new Set<string>(PRESET_ACTIVITIES);
    for (const entry of entries) {
      set.add(entry.activity);
    }
    return Array.from(set);
  }, [entries]);

  const sortedNewestFirst = useMemo(() => sortEntriesNewestFirst(entries), [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedNewestFirst.filter((entry) => {
      if (activityFilter !== 'ALL' && entry.activity !== activityFilter) {
        return false;
      }
      if (fromDate && entry.date < fromDate) {
        return false;
      }
      if (toDate && entry.date > toDate) {
        return false;
      }
      if (q) {
        const hay = `${entry.activity} ${entry.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedNewestFirst, activityFilter, fromDate, toDate, searchQuery]);

  const hasActiveFilter =
    searchQuery.trim() !== '' || activityFilter !== 'ALL' || fromDate !== '' || toDate !== '';

  const resetFilters = () => {
    setSearchQuery('');
    setActivityFilter('ALL');
    setFromDate('');
    setToDate('');
  };

  const filteredMinutesTotal = useMemo(
    () =>
      Math.round(filteredEntries.reduce((sum, entry) => sum + entry.minutes, 0) * 10) / 10,
    [filteredEntries],
  );

  return (
    <section
      aria-labelledby="history-heading"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h2 id="history-heading" className="text-xl font-bold text-slate-900">
            Saved Movement History
          </h2>
          <p className="text-sm text-slate-600 tabular-nums">
            Showing {filteredEntries.length} of {entries.length}{' '}
            {entries.length === 1 ? 'entry' : 'entries'} · {filteredMinutesTotal} min total ·
            Newest first
          </p>
        </div>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Reset Filters
          </button>
        )}
      </div>

      {/* Filter & Live Search Toolbar (F4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pb-5 border-b border-slate-200">
        <div>
          <label htmlFor="history-search" className="block text-xs font-semibold text-slate-600 mb-1">
            Search Activity or Note
          </label>
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="history-search"
              type="search"
              placeholder="e.g. campus, walk, stairs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="history-activity-filter"
            className="block text-xs font-semibold text-slate-600 mb-1"
          >
            Activity Type
          </label>
          <select
            id="history-activity-filter"
            value={activityFilter}
            onChange={(e) => setActivityFilter(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All Activities</option>
            {availableActivities.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="history-from-date" className="block text-xs font-semibold text-slate-600 mb-1">
            From Date
          </label>
          <input
            id="history-from-date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label htmlFor="history-to-date" className="block text-xs font-semibold text-slate-600 mb-1">
            To Date
          </label>
          <input
            id="history-to-date"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Saved Entries List (F2 & F3) */}
      {entries.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-base font-semibold text-slate-800">No movement logged yet</p>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            Add your first session using the form above, or load fictional student data to explore the tracker.
          </p>
          <button
            type="button"
            onClick={onLoadSampleData}
            className="mt-4 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Load Sample Data
          </button>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-base font-semibold text-slate-800">No matching entries</p>
          <p className="text-sm text-slate-600 mt-1">
            Try clearing your search term or expanding the date range.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 mt-2">
          {filteredEntries.map((entry) => {
            const color = getActivityColor(entry.activity);
            const isDeleting = pendingDeleteId === entry.id;
            return (
              <li
                key={entry.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      {entry.activity}
                    </h3>
                  </div>

                  {/* Clean unboxed metadata with typographic separators */}
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-slate-600 tabular-nums pl-5">
                    <span>{formatDisplayDate(entry.date)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-900">{entry.minutes} min</span>
                    <span aria-hidden="true">·</span>
                    <span>Energy {entry.energy}/5</span>
                  </div>

                  {entry.note && (
                    <p className="mt-1.5 text-sm text-slate-600 pl-5 break-words">{entry.note}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 pl-5 sm:pl-0 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditEntry(entry)}
                    className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                    Edit
                  </button>

                  {!isDeleting ? (
                    <button
                      type="button"
                      onClick={() => setPendingDeleteId(entry.id)}
                      className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      Delete
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteEntry(entry.id);
                          setPendingDeleteId(null);
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(null)}
                        className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs sm:text-sm font-medium whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
