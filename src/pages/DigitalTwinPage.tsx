import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { DigitalTwinCanvas, type TwinZone } from '../components/digital-twin/DigitalTwinCanvas';
import { useHealthData } from '../contexts/HealthDataContext';
import { buildMetricSummariesFromRecords } from '../utils/healthMetrics';

const ZONE_INFO: Record<TwinZone, { title: string; metrics: string[]; description: string }> = {
  overview: {
    title: 'Full Body Biometric Overview',
    metrics: ['heart_rate', 'spo2', 'steps', 'calories', 'weight'],
    description:
      'Select any anatomical zone on the 3D model or dock below to inspect genuine measurements.',
  },
  cardiovascular: {
    title: 'Cardiovascular Telemetry',
    metrics: ['heart_rate', 'heart_points'],
    description:
      'Heart core indicator pulses strictly at your latest recorded resting/active heart rate.',
  },
  respiratory: {
    title: 'Blood Oxygen & Recovery',
    metrics: ['spo2', 'sleep'],
    description:
      'Thoracic respiratory overlay reflects genuine SpO2 and sleep recovery records when available.',
  },
  mobility: {
    title: 'Locomotion & Daily Activity',
    metrics: ['steps', 'distance', 'speed', 'active_minutes'],
    description:
      'Lower-limb mobility indicators reflect recorded steps, distance, speed, and active minutes.',
  },
  metabolism: {
    title: 'Energy & Body Composition',
    metrics: ['calories', 'weight', 'height'],
    description:
      'Core metabolic indicators reflect genuine calories expended and recorded body metrics.',
  },
};

export function DigitalTwinPage() {
  const { records: allRecords, loading } = useHealthData();
  const [activeZone, setActiveZone] = useState<TwinZone>('overview');
  const [selectedDate, setSelectedDate] = useState<string>('');

  const filteredRecords = useMemo(() => {
    if (!selectedDate) return allRecords;
    const startIso = `${selectedDate}T00:00:00.000Z`;
    const endIso = `${selectedDate}T23:59:59.999Z`;
    return allRecords.filter((r) => r.recordedAt >= startIso && r.recordedAt <= endIso);
  }, [allRecords, selectedDate]);

  const summaries = useMemo(
    () => buildMetricSummariesFromRecords(filteredRecords),
    [filteredRecords],
  );

  const zoneCfg = ZONE_INFO[activeZone];
  const zoneSummaries = summaries.filter((s) => zoneCfg.metrics.includes(s.metric));
  const primaryMetric = zoneSummaries[0] || summaries[0];
  const chartData = filteredRecords
    .filter((r) => primaryMetric && r.metric === primaryMetric.metric)
    .slice(0, 30)
    .reverse()
    .map((r) => ({
      time: new Date(r.recordedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      value: r.value,
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Interactive 3D Digital Twin
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Visual representation driven exclusively by genuine personal measurements.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-500">Filter Date:</label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono"
          />
          {selectedDate && (
            <button
              type="button"
              onClick={() => setSelectedDate('')}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              All Latest
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7">
          <DigitalTwinCanvas
            summaries={summaries}
            activeZone={activeZone}
            onSelectZone={setActiveZone}
            heightClass="h-[540px]"
          />
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {zoneCfg.title}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {zoneCfg.description}
            </p>

            {loading ? (
              <div className="mt-5 space-y-3">
                <div className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                <div className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              </div>
            ) : zoneSummaries.length === 0 ? (
              <div className="mt-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs text-slate-600 dark:text-slate-400">
                No recorded measurements are available for this zone
                {selectedDate ? ` on ${selectedDate}` : ''}.
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                {zoneSummaries.map((m) => (
                  <div
                    key={m.metric}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {m.label}
                      </span>
                      <span className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {m.latestValue.toLocaleString()}{' '}
                        <span className="text-xs font-normal text-slate-500">{m.unit}</span>
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-slate-500 font-mono">
                      <span>{m.deviceName}</span>
                      <span>{new Date(m.recordedAt).toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {primaryMetric && chartData.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-1">
                {primaryMetric.label} Readings ({primaryMetric.unit})
              </h4>
              <p className="text-xs text-slate-500 mb-4">
                Min {primaryMetric.min} · Avg {primaryMetric.average} · Max {primaryMetric.max}
              </p>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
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
                    <Line
                      type="monotone"
                      dataKey="value"
                      stroke="#0891b2"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
