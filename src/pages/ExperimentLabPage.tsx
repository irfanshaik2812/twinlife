import React, { useState } from 'react';
import { FlaskConical, Plus, Sparkles, Loader2, CheckCircle2, RefreshCw } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from 'recharts';
import { useHealthData } from '../contexts/HealthDataContext';
import { EmptyState } from '../components/common/EmptyState';

const AVAILABLE_METRICS = [
  { id: 'heart_rate', label: 'Heart Rate' },
  { id: 'spo2', label: 'SpO2' },
  { id: 'steps', label: 'Steps' },
  { id: 'distance', label: 'Distance' },
  { id: 'calories', label: 'Calories' },
  { id: 'active_minutes', label: 'Move Minutes' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'weight', label: 'Weight' },
];

const EXPERIMENT_TEMPLATES = [
  {
    name: 'Walk 8,500+ Steps Daily',
    target: 'Increase daily step count by 20%',
    metrics: ['steps', 'heart_rate', 'calories'],
  },
  {
    name: 'Sleep Earlier Consistency',
    target: 'Achieve consistent 7.5h sleep window',
    metrics: ['sleep', 'heart_rate'],
  },
  {
    name: 'Reduce Sedentary Blocks',
    target: 'Add 30+ active minutes daily',
    metrics: ['active_minutes', 'steps', 'heart_points'],
  },
];

export function ExperimentLabPage() {
  const {
    experiments,
    loading,
    createExperimentLocal,
    updateExperimentLocal,
    analyzeExperimentLocal,
  } = useHealthData();

  const today = new Date().toISOString().slice(0, 10);
  const weekAhead = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

  const [showCreate, setShowCreate] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [target, setTarget] = useState('');
  const [durationDays, setDurationDays] = useState(7);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(weekAhead);
  const [selectedMetrics, setSelectedMetrics] = useState<string[]>(['steps', 'heart_rate']);

  const [creating, setCreating] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggleMetric = (id: string) => {
    setSelectedMetrics((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id],
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selectedMetrics.length === 0) return;
    setCreating(true);
    setError(null);
    try {
      await createExperimentLocal({
        name: name.trim(),
        description: description.trim(),
        target: target.trim(),
        durationDays,
        startDate,
        endDate,
        metrics: selectedMetrics,
      });
      setName('');
      setDescription('');
      setTarget('');
      setShowCreate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create experiment.');
    } finally {
      setCreating(false);
    }
  };

  const handleAnalyze = async (id: string) => {
    setAnalyzingId(id);
    setError(null);
    try {
      await analyzeExperimentLocal(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze experiment.');
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleMarkComplete = async (id: string, status: 'active' | 'completed') => {
    setError(null);
    try {
      await updateExperimentLocal(id, { status });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Personal Experiment Lab
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Test lifestyle changes against genuine pre-experiment baselines computed directly from your imported records.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>{showCreate ? 'Close Form' : 'New Experiment'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {showCreate && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Quick Templates:</span>
            {EXPERIMENT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.name}
                type="button"
                onClick={() => {
                  setName(tpl.name);
                  setTarget(tpl.target);
                  setSelectedMetrics(tpl.metrics);
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300 hover:border-blue-500"
              >
                {tpl.name}
              </button>
            ))}
          </div>

          <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Experiment Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Morning Walk & Resting HR Observation"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Description &amp; Hypothesis
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What routine change are you observing?"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Target Goal
              </label>
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="e.g. 9,000 daily steps"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Duration (Days)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value) || 7)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Start Date
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                End Date
              </label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                Relevant Metrics to Track
              </label>
              <div className="flex flex-wrap gap-2">
                {AVAILABLE_METRICS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMetric(m.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                      selectedMetrics.includes(m.id)
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
              <button
                type="submit"
                disabled={creating || selectedMetrics.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Create &amp; Compute Baseline</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      ) : experiments.length === 0 ? (
        <EmptyState
          icon={FlaskConical}
          title="No lifestyle experiments yet"
          description="Create an experiment to establish a genuine baseline from your imported ZIP records and observe how changes relate to your recorded metrics."
        />
      ) : (
        <div className="space-y-6">
          {experiments.map((exp) => {
            const baseline = exp.baselineSummary || {};
            const followup = exp.followupSummary || {};
            const metricKeys = Array.from(
              new Set([...exp.metrics, ...Object.keys(baseline), ...Object.keys(followup)]),
            );
            const chartRows = metricKeys
              .filter((k) => baseline[k] || followup[k])
              .map((k) => ({
                metric: k.replace('_', ' '),
                Baseline: baseline[k]?.avg ?? 0,
                Experiment: followup[k]?.avg ?? 0,
              }));

            const hasBaseline = Object.keys(baseline).length > 0;

            return (
              <div
                key={exp.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        {exp.name}
                      </h3>
                      <span className="font-mono text-xs text-blue-600 dark:text-cyan-400 capitalize">
                        {exp.status}
                      </span>
                    </div>
                    {exp.description && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {exp.description}
                      </p>
                    )}
                    <p className="mt-1.5 font-mono text-xs text-slate-500">
                      Window: {exp.startDate} → {exp.endDate} ({exp.durationDays} days)
                      {exp.target ? ` · Target: ${exp.target}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleAnalyze(exp.id)}
                      disabled={analyzingId === exp.id}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {analyzingId === exp.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>Analyze with Gemini</span>
                    </button>

                    {exp.status !== 'completed' ? (
                      <button
                        type="button"
                        onClick={() => void handleMarkComplete(exp.id, 'completed')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Complete
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleMarkComplete(exp.id, 'active')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Refresh
                      </button>
                    )}
                  </div>
                </div>

                {!hasBaseline && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                    Insufficient historical records exist prior to {exp.startDate} to establish a pre-experiment baseline. Baseline figures are never fabricated.
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {metricKeys.map((m) => {
                    const b = baseline[m];
                    const f = followup[m];
                    return (
                      <div
                        key={m}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-4 text-xs"
                      >
                        <p className="font-semibold text-slate-800 dark:text-slate-200 capitalize mb-2">
                          {m.replace('_', ' ')}
                        </p>
                        <div className="flex justify-between text-slate-600 dark:text-slate-400">
                          <span>Baseline avg:</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                            {b ? `${b.avg} ${b.unit} (${b.count})` : 'No baseline data'}
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between text-slate-600 dark:text-slate-400">
                          <span>Experiment avg:</span>
                          <span className="font-mono tabular-nums font-semibold text-blue-600 dark:text-cyan-400">
                            {f ? `${f.avg} ${f.unit} (${f.count})` : 'No follow-up data'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {chartRows.length > 0 && (
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartRows}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                        <XAxis dataKey="metric" tick={{ fontSize: 11 }} stroke="#94a3b8" />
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
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="Baseline" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Experiment" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {exp.aiExplanation && (
                  <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 p-4">
                    <p className="text-xs font-semibold text-blue-700 dark:text-cyan-400 mb-1.5">
                      Gemini Evidence-Based Interpretation
                    </p>
                    <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {exp.aiExplanation}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
