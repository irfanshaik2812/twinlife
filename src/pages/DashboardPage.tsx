import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  FlaskConical,
  History,
  MessageSquareText,
  Upload,
  Watch,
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
import { useAuth } from '../contexts/AuthContext';
import { useHealthData } from '../contexts/HealthDataContext';
import { EmptyState } from '../components/common/EmptyState';

export function DashboardPage() {
  const { profile, user } = useAuth();
  const { loading, summaries, devices, records, experiments, dateRange } = useHealthData();
  const [selectedChartMetric, setSelectedChartMetric] = useState<string>('');

  useEffect(() => {
    if (summaries.length > 0 && !summaries.some((s) => s.metric === selectedChartMetric)) {
      setSelectedChartMetric(summaries[0].metric);
    }
  }, [summaries, selectedChartMetric]);

  const displayName = profile?.fullName || user?.email?.split('@')[0] || 'Explorer';
  const activeSummary = summaries.find((s) => s.metric === selectedChartMetric) || summaries[0];
  const chartData = records
    .filter((r) => activeSummary && r.metric === activeSummary.metric)
    .slice(0, 40)
    .reverse()
    .map((r) => ({
      time: new Date(r.recordedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      value: r.value,
      timestamp: new Date(r.recordedAt).toLocaleString(),
    }));

  return (
    <div className="space-y-6">
      {/* Welcome Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Welcome back, {displayName}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {summaries.length > 0
              ? `Displaying ${summaries.length} genuine biometric categories (${records.length.toLocaleString()} records${dateRange.start ? ` from ${dateRange.start.slice(0, 10)} to ${dateRange.end?.slice(0, 10)}` : ''}).`
              : 'Import a smartwatch ZIP archive or stream ESP32 readings to populate your metrics.'}
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to="/devices"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Import / Connect Data
          </Link>
        </div>
      </div>

      {/* Dynamic Metric Cards */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-32 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
            />
          ))}
        </div>
      ) : summaries.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No genuine health records imported yet"
          description="LifeTwin AI never fabricates readings. Upload your smartwatch ZIP archive or connect an ESP32 sensor to unlock your dashboard, 3D Digital Twin, Time Travel, Experiment Lab, and AI Insights."
          action={
            <Link
              to="/devices"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Connect Device or Import ZIP
              <ArrowRight className="h-4 w-4" />
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {summaries.map((card) => (
            <button
              key={card.metric}
              type="button"
              onClick={() => setSelectedChartMetric(card.metric)}
              className={`rounded-2xl border p-5 text-left transition-colors ${
                selectedChartMetric === card.metric
                  ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </p>
                {card.changePercent !== null && card.changePercent !== undefined && (
                  <span
                    className={`font-mono text-xs font-medium tabular-nums ${
                      card.changePercent >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {card.changePercent >= 0 ? `+${card.changePercent}%` : `${card.changePercent}%`}
                  </span>
                )}
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {card.latestValue.toLocaleString()}
                </span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {card.unit}
                </span>
              </div>
              <p className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400">
                {card.deviceName} · {new Date(card.recordedAt).toLocaleDateString()}
              </p>
            </button>
          ))}
        </div>
      )}

      {/* Trend Chart + Devices & Experiments */}
      {summaries.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {activeSummary?.label || 'Metric'} Historical Trend
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Most recent {chartData.length} genuine measurements ({activeSummary?.unit})
                </p>
              </div>
              <select
                value={activeSummary?.metric || ''}
                onChange={(e) => setSelectedChartMetric(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium"
              >
                {summaries.map((s) => (
                  <option key={s.metric} value={s.metric}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="dashMetricFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="time" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #1e293b',
                      borderRadius: '10px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke="#2563eb"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#dashMetricFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Data Sources
                </h3>
                <Link
                  to="/devices"
                  className="text-xs font-medium text-blue-600 dark:text-cyan-400 hover:underline"
                >
                  Manage
                </Link>
              </div>
              {devices.length === 0 ? (
                <p className="text-xs text-slate-500">No active devices linked.</p>
              ) : (
                <div className="space-y-2.5">
                  {devices.slice(0, 4).map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0 last:pb-0"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Watch className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400 shrink-0" />
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {d.deviceName}
                        </span>
                      </div>
                      <span className="font-mono text-slate-500 tabular-nums shrink-0">
                        {d.recordCount.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Recent Experiments
                </h3>
                <Link
                  to="/experiments"
                  className="text-xs font-medium text-blue-600 dark:text-cyan-400 hover:underline"
                >
                  Lab
                </Link>
              </div>
              {experiments.length === 0 ? (
                <p className="text-xs text-slate-500">No personal experiments created yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {experiments.slice(0, 3).map((exp) => (
                    <div
                      key={exp.id}
                      className="text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0 last:pb-0"
                    >
                      <p className="font-medium text-slate-800 dark:text-slate-200">{exp.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {exp.startDate} → {exp.endDate} · {exp.status}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Navigation to Five Primary Destinations */}
      <div>
        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-3">
          Intelligence Destinations
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              to: '/assistant',
              label: 'AI Assistant',
              desc: 'Ask Gemini about your records',
              icon: MessageSquareText,
            },
            {
              to: '/digital-twin',
              label: '3D Digital Twin',
              desc: 'Interactive biometric body model',
              icon: Activity,
            },
            {
              to: '/time-travel',
              label: 'Time Travel',
              desc: 'Explore historical dates',
              icon: History,
            },
            {
              to: '/experiments',
              label: 'Experiment Lab',
              desc: 'Test lifestyle hypotheses',
              icon: FlaskConical,
            },
            {
              to: '/insights',
              label: 'AI Insights',
              desc: 'Smartwatch archive analytics',
              icon: BarChart3,
            },
          ].map((dest) => {
            const Icon = dest.icon;
            return (
              <Link
                key={dest.to}
                to={dest.to}
                className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-blue-500 transition-colors"
              >
                <Icon className="h-5 w-5 text-blue-600 dark:text-cyan-400" />
                <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-cyan-400">
                  {dest.label}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{dest.desc}</p>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
