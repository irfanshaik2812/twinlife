import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMetricSummariesFromRecords,
  computeExperimentPeriodsFromRecords,
  deriveDevicesFromRecords,
} from '../../src/utils/healthMetrics.ts';
import type { NormalizedHealthRecord } from '../../src/types/health.ts';

const SAMPLE_RECORDS: NormalizedHealthRecord[] = [
  {
    id: '1',
    userId: 'u1',
    metric: 'heart_rate',
    metricLabel: 'Heart Rate',
    value: 68,
    unit: 'bpm',
    recordedAt: '2025-02-01T08:00:00.000Z',
    source: 'Fastrack Smart World ZIP:hr.csv',
    deviceName: 'Fastrack Volt S1',
    provenance: 'fastrack_zip',
    batchId: 'b1',
  },
  {
    id: '2',
    userId: 'u1',
    metric: 'heart_rate',
    metricLabel: 'Heart Rate',
    value: 74,
    unit: 'bpm',
    recordedAt: '2025-02-10T08:00:00.000Z',
    source: 'Fastrack Smart World ZIP:hr.csv',
    deviceName: 'Fastrack Volt S1',
    provenance: 'fastrack_zip',
    batchId: 'b1',
  },
  {
    id: '3',
    userId: 'u1',
    metric: 'steps',
    metricLabel: 'Steps',
    value: 8200,
    unit: 'steps',
    recordedAt: '2025-02-10T23:00:00.000Z',
    source: 'Fastrack Smart World ZIP:steps.csv',
    deviceName: 'Fastrack Volt S1',
    provenance: 'fastrack_zip',
    batchId: 'b1',
  },
];

test('buildMetricSummariesFromRecords computes genuine stats without inventing metrics', () => {
  const summaries = buildMetricSummariesFromRecords(SAMPLE_RECORDS);
  assert.equal(summaries.length, 2);

  const hr = summaries.find((s) => s.metric === 'heart_rate')!;
  assert.equal(hr.latestValue, 74);
  assert.equal(hr.min, 68);
  assert.equal(hr.max, 74);
  assert.equal(hr.average, 71);
  assert.equal(hr.recordCount, 2);
});

test('deriveDevicesFromRecords marks ZIP imports clearly as Connected — ZIP Data Imported', () => {
  const devices = deriveDevicesFromRecords(SAMPLE_RECORDS, [
    {
      id: 'b1',
      archiveName: 'fastrack.zip',
      archiveSource: 'Fastrack Smart World ZIP',
      importedAt: '2025-02-11T00:00:00.000Z',
      filesDiscovered: 1,
      filesProcessed: 1,
      unsupportedFiles: 0,
      emptyFiles: 0,
      validRecords: 3,
      importedRecords: 3,
      duplicateRecords: 0,
      invalidRecords: 0,
      recordsByMetric: { 'Heart Rate': 2, Steps: 1 },
      recordsByDevice: { 'Fastrack Volt S1': 3 },
      dateRange: { start: '2025-02-01T08:00:00.000Z', end: '2025-02-10T23:00:00.000Z' },
      skippedReasons: [],
    },
  ]);

  assert.equal(devices.length, 1);
  assert.equal(devices[0].deviceName, 'Fastrack Volt S1');
  assert.equal(devices[0].status, 'Connected — ZIP Data Imported');
  assert.equal(devices[0].connectionMode, 'historical_import');
  assert.equal(devices[0].dataSource, 'Fastrack Smart World ZIP');
});

test('computeExperimentPeriodsFromRecords calculates genuine baseline and follow-up averages', () => {
  const periods = computeExperimentPeriodsFromRecords(
    SAMPLE_RECORDS,
    '2025-02-08',
    '2025-02-14',
    7,
    ['heart_rate', 'steps'],
  );

  assert.equal(periods.baselineSummary.heart_rate.avg, 68);
  assert.equal(periods.baselineSummary.heart_rate.count, 1);
  assert.equal(periods.followupSummary.heart_rate.avg, 74);
  assert.equal(periods.followupSummary.steps.avg, 8200);
  assert.equal(periods.baselineSummary.steps, undefined); // no baseline steps -> not fabricated
});
