import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatHealthRecordsAsCsv,
  formatHealthRecordsAsJson,
} from '../../src/utils/exportFormatter.ts';
import type { NormalizedHealthRecord } from '../../src/types/health.ts';

const sampleRecords: NormalizedHealthRecord[] = [
  {
    id: 'rec-1',
    userId: 'user-1',
    metric: 'heart_rate',
    metricLabel: 'Heart Rate',
    value: 72,
    unit: 'bpm',
    recordedAt: '2026-12-01T10:00:00.000Z',
    endTime: null,
    source: 'raw:com.google.heart_rate.bpm:health_platform',
    deviceName: 'Fastrack Smart, "Pro"',
    dataTypeName: 'com.google.heart_rate.bpm',
    provenance: 'google_takeout',
    batchId: 'batch-1',
  },
];

test('formatHealthRecordsAsCsv formats and escapes CSV rows properly', () => {
  const csv = formatHealthRecordsAsCsv(sampleRecords);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2);
  assert.equal(
    lines[0],
    'id,recorded_at,end_time,metric,metric_label,value,unit,device_name,source,provenance,batch_id,data_type_name',
  );
  assert.ok(lines[1].includes('"Fastrack Smart, ""Pro"""'));
  assert.ok(lines[1].includes('72,bpm'));
});

test('formatHealthRecordsAsJson returns formatted JSON with user metadata and records', () => {
  const raw = formatHealthRecordsAsJson(sampleRecords, {
    userId: 'user-1',
    userEmail: 'test@example.com',
    metric: 'all',
  });
  const parsed = JSON.parse(raw) as {
    platform: string;
    totalRecords: number;
    user: { id: string; email: string };
    records: NormalizedHealthRecord[];
  };
  assert.equal(parsed.platform, 'LifeTwin AI');
  assert.equal(parsed.totalRecords, 1);
  assert.equal(parsed.user.id, 'user-1');
  assert.equal(parsed.records[0].metric, 'heart_rate');
});
