import type { NormalizedHealthRecord } from '../types/health.ts';

export function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatHealthRecordsAsCsv(records: NormalizedHealthRecord[]): string {
  const headers = [
    'id',
    'recorded_at',
    'end_time',
    'metric',
    'metric_label',
    'value',
    'unit',
    'device_name',
    'source',
    'provenance',
    'batch_id',
    'data_type_name',
  ];

  const rows = records.map((r) =>
    [
      escapeCsvCell(r.id),
      escapeCsvCell(r.recordedAt),
      escapeCsvCell(r.endTime),
      escapeCsvCell(r.metric),
      escapeCsvCell(r.metricLabel),
      escapeCsvCell(r.value),
      escapeCsvCell(r.unit),
      escapeCsvCell(r.deviceName),
      escapeCsvCell(r.source),
      escapeCsvCell(r.provenance),
      escapeCsvCell(r.batchId),
      escapeCsvCell(r.dataTypeName),
    ].join(','),
  );

  return [headers.join(','), ...rows].join('\r\n');
}

export function formatHealthRecordsAsJson(
  records: NormalizedHealthRecord[],
  meta: {
    userId: string;
    userEmail: string;
    metric?: string;
    takeoutOnly?: boolean;
    startDate?: string | null;
    endDate?: string | null;
  },
): string {
  return JSON.stringify(
    {
      platform: 'LifeTwin AI',
      exportedAt: new Date().toISOString(),
      user: {
        id: meta.userId,
        email: meta.userEmail,
      },
      filters: {
        metric: meta.metric || 'all',
        takeoutOnly: Boolean(meta.takeoutOnly),
        startDate: meta.startDate || null,
        endDate: meta.endDate || null,
      },
      totalRecords: records.length,
      records,
    },
    null,
    2,
  );
}
