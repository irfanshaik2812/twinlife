import type {
  DeviceConnectionInfo,
  ImportReport,
  MetricCategory,
  MetricSummaryCard,
  NormalizedHealthRecord,
} from '../types/health.ts';

export const METRIC_LABELS: Record<string, { label: string; defaultUnit: string }> = {
  heart_rate: { label: 'Heart Rate', defaultUnit: 'bpm' },
  spo2: { label: 'SpO2', defaultUnit: '%' },
  steps: { label: 'Steps', defaultUnit: 'steps' },
  distance: { label: 'Distance', defaultUnit: 'm' },
  calories: { label: 'Calories', defaultUnit: 'kcal' },
  sleep: { label: 'Sleep', defaultUnit: 'min' },
  active_minutes: { label: 'Move Minutes', defaultUnit: 'min' },
  heart_points: { label: 'Heart Points', defaultUnit: 'pts' },
  weight: { label: 'Weight', defaultUnit: 'kg' },
  height: { label: 'Height', defaultUnit: 'm' },
  speed: { label: 'Speed', defaultUnit: 'm/s' },
};

export function normalizeMetricKey(raw: string): MetricCategory {
  const s = (raw || '').toLowerCase().trim();
  if (s.includes('heart_rate') || s === 'hr' || s === 'bpm' || s === 'heart rate' || s === 'pulse') {
    return 'heart_rate';
  }
  if (s.includes('spo2') || s.includes('oxygen') || s === 'o2') return 'spo2';
  if (s.includes('step')) return 'steps';
  if (s.includes('distance') || s === 'dist') return 'distance';
  if (s.includes('calor') || s === 'kcal') return 'calories';
  if (s.includes('sleep')) return 'sleep';
  if (s.includes('active_min') || s.includes('move_min') || s.includes('exercise_min')) {
    return 'active_minutes';
  }
  if (s.includes('heart_point') || s.includes('heart_min')) return 'heart_points';
  if (s.includes('weight')) return 'weight';
  if (s.includes('height')) return 'height';
  if (s.includes('speed')) return 'speed';
  return s || 'unknown';
}

export function isZipImportedProvenance(provenance: string): boolean {
  return (
    provenance === 'google_takeout' ||
    provenance === 'fastrack_zip' ||
    provenance === 'smartwatch_zip'
  );
}

export function buildMetricSummariesFromRecords(
  records: NormalizedHealthRecord[],
): MetricSummaryCard[] {
  const grouped = new Map<string, NormalizedHealthRecord[]>();
  for (const r of records) {
    const list = grouped.get(r.metric) || [];
    list.push(r);
    grouped.set(r.metric, list);
  }

  const summaries: MetricSummaryCard[] = [];
  for (const [metric, list] of grouped.entries()) {
    const sorted = [...list].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
    const latest = sorted[0];
    const values = sorted.map((x) => x.value).filter((v) => Number.isFinite(v));
    if (values.length === 0) continue;

    const sum = values.reduce((acc, v) => acc + v, 0);
    const avg = sum / values.length;
    const min = Math.min(...values);
    const max = Math.max(...values);

    // Daily total or daily average across distinct dates
    const dailyTotals = new Map<string, number>();
    for (const r of sorted) {
      const day = r.recordedAt.slice(0, 10);
      dailyTotals.set(day, (dailyTotals.get(day) || 0) + r.value);
    }
    const dailyAverage =
      dailyTotals.size > 0
        ? Number(
            (
              Array.from(dailyTotals.values()).reduce((a, b) => a + b, 0) /
              dailyTotals.size
            ).toFixed(2),
          )
        : undefined;

    const latestMs = new Date(latest.recordedAt).getTime();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const recent = sorted.filter((r) => latestMs - new Date(r.recordedAt).getTime() <= sevenDaysMs);
    const prior = sorted.filter((r) => {
      const diff = latestMs - new Date(r.recordedAt).getTime();
      return diff > sevenDaysMs && diff <= 2 * sevenDaysMs;
    });

    let previousPeriodAvg: number | null = null;
    let changePercent: number | null = null;
    if (recent.length > 0 && prior.length > 0) {
      const recentAvg = recent.reduce((a, b) => a + b.value, 0) / recent.length;
      previousPeriodAvg = prior.reduce((a, b) => a + b.value, 0) / prior.length;
      if (previousPeriodAvg !== 0) {
        changePercent = Number(
          (((recentAvg - previousPeriodAvg) / previousPeriodAvg) * 100).toFixed(1),
        );
      }
    }

    summaries.push({
      metric,
      label: latest.metricLabel,
      latestValue: Number(latest.value.toFixed(2)),
      unit: latest.unit,
      recordedAt: latest.recordedAt,
      source: latest.source,
      deviceName: latest.deviceName,
      recordCount: sorted.length,
      min: Number(min.toFixed(2)),
      max: Number(max.toFixed(2)),
      average: Number(avg.toFixed(2)),
      dailyAverage,
      previousPeriodAvg: previousPeriodAvg !== null ? Number(previousPeriodAvg.toFixed(2)) : null,
      changePercent,
      provenance: latest.provenance,
    });
  }

  return summaries;
}

export function deriveDevicesFromRecords(
  records: NormalizedHealthRecord[],
  importReports: ImportReport[] = [],
): DeviceConnectionInfo[] {
  const map = new Map<string, DeviceConnectionInfo>();

  for (const r of records) {
    const key = r.deviceName || 'Smartwatch Archive';
    const existing = map.get(key);
    const isZip = isZipImportedProvenance(r.provenance);
    const matchingReport = importReports.find((rep) => rep.id && rep.id === r.batchId);

    if (existing) {
      existing.recordCount += 1;
      if (!existing.availableMetrics.includes(r.metricLabel)) {
        existing.availableMetrics.push(r.metricLabel);
      }
      if (!existing.lastSyncAt || r.recordedAt > existing.lastSyncAt) {
        existing.lastSyncAt = r.recordedAt;
      }
    } else {
      map.set(key, {
        id: `dev-${key.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        deviceName: key,
        deviceType:
          r.provenance === 'esp32_sensor'
            ? 'esp32'
            : isZip
              ? 'takeout'
              : 'smartwatch',
        connectionMode:
          r.provenance === 'esp32_sensor'
            ? 'live'
            : r.provenance === 'smartwatch_sync'
              ? 'periodic_sync'
              : 'historical_import',
        status: isZip ? 'Connected — ZIP Data Imported' : 'Connected',
        dataSource:
          matchingReport?.archiveSource ||
          (r.provenance === 'fastrack_zip'
            ? 'Fastrack Smart World ZIP'
            : r.provenance === 'google_takeout'
              ? 'Google Takeout ZIP'
              : r.provenance === 'smartwatch_zip'
                ? 'Smartwatch ZIP Archive'
                : r.source),
        availableMetrics: [r.metricLabel],
        lastSyncAt: r.recordedAt,
        recordCount: 1,
      });
    }
  }

  return Array.from(map.values());
}

export function computeExperimentPeriodsFromRecords(
  records: NormalizedHealthRecord[],
  startDate: string,
  endDate: string,
  durationDays: number,
  metrics: string[],
): {
  baselineSummary: Record<string, { avg: number; count: number; unit: string }>;
  followupSummary: Record<string, { avg: number; count: number; unit: string }>;
} {
  const startMs = new Date(`${startDate}T00:00:00.000Z`).getTime();
  const baselineStartIso = new Date(startMs - durationDays * 86400_000).toISOString();
  const baselineEndIso = new Date(startMs - 1).toISOString();
  const followupStartIso = `${startDate}T00:00:00.000Z`;
  const followupEndIso = `${endDate}T23:59:59.999Z`;

  const baselineRecords = records.filter(
    (r) => r.recordedAt >= baselineStartIso && r.recordedAt <= baselineEndIso,
  );
  const followupRecords = records.filter(
    (r) => r.recordedAt >= followupStartIso && r.recordedAt <= followupEndIso,
  );

  const summarize = (recs: NormalizedHealthRecord[]) => {
    const out: Record<string, { avg: number; count: number; unit: string }> = {};
    for (const m of metrics) {
      const norm = normalizeMetricKey(m);
      const matching = recs.filter((r) => r.metric === norm);
      if (matching.length > 0) {
        const avg = matching.reduce((acc, item) => acc + item.value, 0) / matching.length;
        out[norm] = {
          avg: Number(avg.toFixed(2)),
          count: matching.length,
          unit: matching[0].unit,
        };
      }
    }
    return out;
  };

  return {
    baselineSummary: summarize(baselineRecords),
    followupSummary: summarize(followupRecords),
  };
}
