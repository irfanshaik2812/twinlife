import { useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  Sparkles,
  Loader2,
  Upload,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api } from '../services/api';
import { useHealthData } from '../contexts/HealthDataContext';
import { buildMetricSummariesFromRecords } from '../utils/healthMetrics';
import { EmptyState } from '../components/common/EmptyState';
import { TakeoutZipUploader } from '../components/devices/TakeoutZipUploader';

export function AiInsightsPage() {
  const { zipRecords, importHistory, loading } = useHealthData();
  const [showUploader, setShowUploader] = useState(false);

  // Filters
  const [metricFilter, setMetricFilter] = useState<string>('all');
  const [deviceFilter, setDeviceFilter] = useState<string>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [aggMode, setAggMode] = useState<'raw' | 'daily' | 'weekly' | 'monthly'>('daily');

  // Table pagination & sorting
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;

  // Gemini Insights
  const [generatingInsights, setGeneratingInsights] = useState(false);
  const [insights, setInsights] = useState<
    Array<{ title: string; category: string; observation: string; evidence: string; type: string }>
  >([]);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const discoveredDevices = useMemo(
    () => Array.from(new Set(zipRecords.map((r) => r.deviceName))),
    [zipRecords],
  );

  const allZipSummaries = useMemo(
    () => buildMetricSummariesFromRecords(zipRecords),
    [zipRecords],
  );

  const filteredRecords = useMemo(() => {
    const startIso = startDate ? `${startDate}T00:00:00.000Z` : null;
    const endIso = endDate ? `${endDate}T23:59:59.999Z` : null;
    return zipRecords.filter((r) => {
      if (metricFilter !== 'all' && r.metric !== metricFilter) return false;
      if (deviceFilter !== 'all' && r.deviceName !== deviceFilter) return false;
      if (batchFilter !== 'all' && r.batchId !== batchFilter) return false;
      if (startIso && r.recordedAt < startIso) return false;
      if (endIso && r.recordedAt > endIso) return false;
      return true;
    });
  }, [zipRecords, metricFilter, deviceFilter, batchFilter, startDate, endDate]);

  const summaries = useMemo(
    () => buildMetricSummariesFromRecords(filteredRecords),
    [filteredRecords],
  );

  const dateRange = useMemo(() => {
    if (filteredRecords.length === 0) return { start: null, end: null };
    const sorted = filteredRecords.map((r) => r.recordedAt).sort();
    return { start: sorted[0], end: sorted[sorted.length - 1] };
  }, [filteredRecords]);

  const chartMetric = useMemo(() => {
    if (metricFilter !== 'all') {
      return summaries.find((s) => s.metric === metricFilter) || summaries[0];
    }
    return summaries[0];
  }, [metricFilter, summaries]);

  const chartSeries = useMemo(() => {
    if (!chartMetric) return [];
    const matching = filteredRecords
      .filter((r) => r.metric === chartMetric.metric)
      .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));

    if (aggMode === 'raw') {
      return matching.slice(-80).map((r) => ({
        label: new Date(r.recordedAt).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        value: r.value,
      }));
    }

    const sumMetric = ['steps', 'calories', 'distance', 'active_minutes', 'heart_points', 'sleep'].includes(
      chartMetric.metric,
    );

    const buckets = new Map<string, { sum: number; count: number }>();
    for (const r of matching) {
      let key = r.recordedAt.slice(0, 10);
      if (aggMode === 'monthly') {
        key = r.recordedAt.slice(0, 7);
      } else if (aggMode === 'weekly') {
        const d = new Date(r.recordedAt);
        const day = d.getUTCDay();
        d.setUTCDate(d.getUTCDate() - day);
        key = d.toISOString().slice(0, 10);
      }
      const prev = buckets.get(key) || { sum: 0, count: 0 };
      prev.sum += r.value;
      prev.count += 1;
      buckets.set(key, prev);
    }

    return Array.from(buckets.entries()).map(([label, b]) => ({
      label,
      value: Number((sumMetric && aggMode === 'daily' ? b.sum : b.sum / b.count).toFixed(2)),
    }));
  }, [filteredRecords, chartMetric, aggMode]);

  const sortedRecords = useMemo(() => {
    return [...filteredRecords].sort((a, b) =>
      sortAsc ? a.recordedAt.localeCompare(b.recordedAt) : b.recordedAt.localeCompare(a.recordedAt),
    );
  }, [filteredRecords, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(sortedRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = sortedRecords.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const exportCsv = () => {
    const header = ['Timestamp', 'Metric', 'Value', 'Unit', 'Device', 'Source', 'ImportBatch'];
    const lines = sortedRecords.map((r) =>
      [
        r.recordedAt,
        r.metricLabel,
        r.value,
        r.unit,
        `"${r.deviceName.replace(/"/g, '""')}"`,
        `"${r.source.replace(/"/g, '""')}"`,
        r.batchId || '',
      ].join(','),
    );
    const blob = new Blob([[header.join(','), ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifetwin-zip-insights-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateInsights = async () => {
    setGeneratingInsights(true);
    setInsightsError(null);
    try {
      const res = await api.generateTakeoutInsights({
        summaries,
        dateRange,
        devices: discoveredDevices,
        totalRecords: filteredRecords.length,
      });
      setInsights(res.insights);
    } catch (err) {
      setInsightsError(err instanceof Error ? err.message : 'Unable to generate Gemini insights.');
    } finally {
      setGeneratingInsights(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            AI Insights — Smartwatch &amp; Health Archive Analytics
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Powered directly by your imported smartwatch ZIP measurements with traceable Gemini pattern analysis.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowUploader(!showUploader)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Upload className="h-4 w-4" />
            <span>{showUploader ? 'Hide Uploader' : 'Import Health ZIP'}</span>
          </button>
          {filteredRecords.length > 0 && (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-cyan-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:opacity-90"
            >
              <Download className="h-4 w-4" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {showUploader && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <TakeoutZipUploader />
        </div>
      )}

      {/* Overview Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Imported Records</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {filteredRecords.length.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Metric Categories</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {summaries.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Detected Devices</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {discoveredDevices.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Import Batches</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {importHistory.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Historical Range</p>
          <p className="mt-1 font-mono text-xs font-semibold text-slate-900 dark:text-white">
            {dateRange.start
              ? `${dateRange.start.slice(0, 10)} → ${dateRange.end?.slice(0, 10)}`
              : 'No imports'}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">
            Metric Category
          </label>
          <select
            value={metricFilter}
            onChange={(e) => {
              setMetricFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Discovered Metrics</option>
            {allZipSummaries.map((s) => (
              <option key={s.metric} value={s.metric}>
                {s.label} ({s.recordCount})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">
            Source Device
          </label>
          <select
            value={deviceFilter}
            onChange={(e) => {
              setDeviceFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Devices</option>
            {discoveredDevices.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">
            Import Batch
          </label>
          <select
            value={batchFilter}
            onChange={(e) => {
              setBatchFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Batches</option>
            {importHistory.map((b) => (
              <option key={b.id || b.importedAt} value={b.id || ''}>
                {b.archiveName} ({new Date(b.importedAt).toLocaleDateString()})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Start Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">End Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono"
          />
        </div>
      </div>

      {loading ? (
        <div className="h-64 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      ) : filteredRecords.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No imported smartwatch records match your selection"
          description="AI Insights analyzes genuine health records directly extracted from your uploaded smartwatch ZIP archive. Upload a ZIP archive to explore metrics and Gemini insights."
          action={
            <button
              type="button"
              onClick={() => setShowUploader(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Upload className="h-4 w-4" />
              Upload Smartwatch ZIP
            </button>
          }
        />
      ) : (
        <>
          {/* Discovered Metric Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {summaries.map((s) => (
              <button
                key={s.metric}
                type="button"
                onClick={() => setMetricFilter(s.metric)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  chartMetric?.metric === s.metric
                    ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/25'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <p className="text-xs font-medium text-slate-500">{s.label}</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                  {s.latestValue.toLocaleString()}{' '}
                  <span className="text-xs font-normal text-slate-500">{s.unit} latest</span>
                </p>
                <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                  Avg {s.average} · {s.min}–{s.max} · {s.recordCount.toLocaleString()} pts
                </p>
              </button>
            ))}
          </div>

          {/* Analytics Chart */}
          {chartMetric && chartSeries.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {chartMetric.label} ({chartMetric.unit})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Min {chartMetric.min} · Avg {chartMetric.average} · Max {chartMetric.max}
                  </p>
                </div>

                <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                  {(['raw', 'daily', 'weekly', 'monthly'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setAggMode(m)}
                      className={`rounded-lg px-3 py-1 text-xs font-medium capitalize ${
                        aggMode === m
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartSeries}>
                    <defs>
                      <linearGradient id="insightsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0891b2" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#0891b2" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid #1e293b',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#0891b2"
                      strokeWidth={2}
                      fill="url(#insightsFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Gemini Traceable Insights */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Gemini Traceable Pattern Analysis
                </h3>
                <p className="text-xs text-slate-500">
                  Every insight cites supporting record counts and measured ranges from your imported archive.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateInsights()}
                disabled={generatingInsights}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {generatingInsights ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>Generate Insights</span>
              </button>
            </div>

            {insightsError && <p className="text-xs text-rose-600">{insightsError}</p>}

            {insights.length > 0 && (
              <div className="grid gap-4 md:grid-cols-2">
                {insights.map((ins, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-blue-600 dark:text-cyan-400">
                        {ins.category}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 capitalize">
                        {ins.type}
                      </span>
                    </div>
                    <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      {ins.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {ins.observation}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 border-t border-slate-200/70 dark:border-slate-800 pt-2">
                      Evidence: {ins.evidence}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Paginated Data Table */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Imported Measurements ({sortedRecords.length.toLocaleString()})
              </h3>
              <button
                type="button"
                onClick={() => setSortAsc(!sortAsc)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>{sortAsc ? 'Oldest First' : 'Newest First'}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Timestamp</th>
                    <th className="px-4 py-3 font-medium">Metric</th>
                    <th className="px-4 py-3 font-medium text-right">Value</th>
                    <th className="px-4 py-3 font-medium">Unit</th>
                    <th className="px-4 py-3 font-medium">Device / Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pageRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {new Date(row.recordedAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                        {row.metricLabel}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {row.value}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-500">{row.unit}</td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 truncate max-w-[260px]">
                        {row.deviceName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-6 py-3 text-xs text-slate-500">
              <span>
                Page {safePage} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
