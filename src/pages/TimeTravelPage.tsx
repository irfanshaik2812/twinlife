import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar, ArrowLeftRight } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { DigitalTwinCanvas, type TwinZone } from '../components/digital-twin/DigitalTwinCanvas';
import { useHealthData } from '../contexts/HealthDataContext';
import { buildMetricSummariesFromRecords } from '../utils/healthMetrics';

type PeriodMode = 'day' | 'week' | 'month' | 'custom';

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function getPeriodRange(mode: PeriodMode, anchor: string, customStart: string, customEnd: string) {
  if (mode === 'custom') {
    return {
      start: `${customStart}T00:00:00.000Z`,
      end: `${customEnd}T23:59:59.999Z`,
      label: `${customStart} to ${customEnd}`,
    };
  }
  if (mode === 'week') {
    const start = shiftDateStr(anchor, -6);
    return {
      start: `${start}T00:00:00.000Z`,
      end: `${anchor}T23:59:59.999Z`,
      label: `${start} — ${anchor}`,
    };
  }
  if (mode === 'month') {
    const start = shiftDateStr(anchor, -29);
    return {
      start: `${start}T00:00:00.000Z`,
      end: `${anchor}T23:59:59.999Z`,
      label: `${start} — ${anchor}`,
    };
  }
  return {
    start: `${anchor}T00:00:00.000Z`,
    end: `${anchor}T23:59:59.999Z`,
    label: anchor,
  };
}

export function TimeTravelPage() {
  const { records: allRecords, dateRange, loading } = useHealthData();
  const todayStr = new Date().toISOString().slice(0, 10);
  const latestImportedDate = dateRange.end ? dateRange.end.slice(0, 10) : todayStr;

  const [mode, setMode] = useState<PeriodMode>('day');
  const [anchorDate, setAnchorDate] = useState(latestImportedDate);
  const [customStart, setCustomStart] = useState(shiftDateStr(latestImportedDate, -7));
  const [customEnd, setCustomEnd] = useState(latestImportedDate);
  const [compareDate, setCompareDate] = useState('');
  const [activeZone, setActiveZone] = useState<TwinZone>('overview');

  const range = getPeriodRange(mode, anchorDate, customStart, customEnd);

  const records = useMemo(
    () =>
      allRecords.filter(
        (r) => r.recordedAt >= range.start && r.recordedAt <= range.end,
      ),
    [allRecords, range.start, range.end],
  );

  const summaries = useMemo(() => buildMetricSummariesFromRecords(records), [records]);

  const compareSummaries = useMemo(() => {
    if (!compareDate) return [];
    const compRange = getPeriodRange('day', compareDate, compareDate, compareDate);
    const compRecords = allRecords.filter(
      (r) => r.recordedAt >= compRange.start && r.recordedAt <= compRange.end,
    );
    return buildMetricSummariesFromRecords(compRecords);
  }, [allRecords, compareDate]);

  const stepPeriod = (dir: -1 | 1) => {
    const stepDays = mode === 'month' ? 30 : mode === 'week' ? 7 : 1;
    setAnchorDate((prev) => shiftDateStr(prev, dir * stepDays));
  };

  const chartMetric = summaries[0];
  const chartData = records
    .filter((r) => chartMetric && r.metric === chartMetric.metric)
    .slice(0, 40)
    .reverse()
    .map((r) => ({
      time:
        mode === 'day'
          ? new Date(r.recordedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : r.recordedAt.slice(0, 10),
      value: r.value,
    }));

  return (
    <div className="space-y-6">
      {/* Time Controls Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Time Travel Digital Twin
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Inspect genuine historical states and compare periods without fabricated interpolation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              {(['day', 'week', 'month', 'custom'] as PeriodMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                    mode === m
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {mode !== 'custom' ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stepPeriod(-1)}
                  aria-label="Previous period"
                  className="rounded-xl border border-slate-200 dark:border-slate-700 p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={anchorDate}
                    onChange={(e) => setAnchorDate(e.target.value)}
                    className="bg-transparent text-xs font-mono focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => stepPeriod(1)}
                  aria-label="Next period"
                  className="rounded-xl border border-slate-200 dark:border-slate-700 p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs font-mono">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5"
                />
                <span>to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
            )}
          </div>
        </div>

        {/* Period Comparison Control */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs">
          <div className="font-mono text-slate-600 dark:text-slate-300">
            Active Window: <strong>{range.label}</strong> ({records.length} records)
          </div>
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400" />
            <span className="text-slate-500">Compare vs date:</span>
            <input
              type="date"
              value={compareDate}
              onChange={(e) => setCompareDate(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-mono"
            />
            {compareDate && (
              <button
                type="button"
                onClick={() => setCompareDate('')}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Twin + Historical Readouts */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-6">
          <DigitalTwinCanvas
            summaries={summaries}
            activeZone={activeZone}
            onSelectZone={setActiveZone}
            heightClass="h-[480px]"
          />
        </div>

        <div className="lg:col-span-6 space-y-5">
          {loading ? (
            <div className="h-48 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
          ) : summaries.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
              <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                No recorded data is available for this date.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {dateRange.end
                  ? `Your imported records span ${dateRange.start?.slice(0, 10)} to ${dateRange.end.slice(0, 10)}.`
                  : 'Import a smartwatch ZIP archive to explore historical dates.'}
              </p>
              {dateRange.end && anchorDate !== dateRange.end.slice(0, 10) && (
                <button
                  type="button"
                  onClick={() => setAnchorDate(dateRange.end!.slice(0, 10))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Jump to Latest Imported Date ({dateRange.end.slice(0, 10)})
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {summaries.map((s) => {
                  const comp = compareSummaries.find((c) => c.metric === s.metric);
                  return (
                    <div
                      key={s.metric}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
                    >
                      <p className="text-xs font-medium text-slate-500">{s.label}</p>
                      <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {s.average.toLocaleString()}{' '}
                        <span className="text-xs font-normal text-slate-500">{s.unit} avg</span>
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-slate-500">
                        Min {s.min} · Max {s.max} · {s.recordCount} samples
                      </p>
                      {comp && (
                        <p className="mt-1.5 font-mono text-[11px] text-blue-600 dark:text-cyan-400">
                          vs {compareDate}: {comp.average} {comp.unit}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {chartMetric && chartData.length > 0 && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-3">
                    {chartMetric.label} Timeline ({range.label})
                  </h4>
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                        <XAxis dataKey="time" tick={{ fontSize: 10 }} stroke="#94a3b8" />
                        <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            border: '1px solid #1e293b',
                            borderRadius: '8px',
                            color: '#f8fafc',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="value" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
