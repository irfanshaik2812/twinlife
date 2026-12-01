import test from 'node:test';
import assert from 'node:assert/strict';
import AdmZip from 'adm-zip';
import {
  extractDeviceName,
  nanosToIsoString,
  parseGoogleTakeoutZip,
} from '../parsers/takeoutZipParser.ts';

test('nanosToIsoString preserves precision without throwing', () => {
  const iso = nanosToIsoString('1732100000000000000');
  assert.equal(iso, '2024-11-20T10:53:20.000Z');
});

test('extractDeviceName detects Fastrack device from Data Source', () => {
  const name = extractDeviceName(
    'raw:com.google.heart_rate.bpm:com.titan.fastrack.reflex:Fastrack Smart:FT_38136::health_platform',
  );
  assert.equal(name, 'Fastrack Smart (FT_38136)');
});

test('parseGoogleTakeoutZip parses heart rate and deduplicates identical records', () => {
  const zip = new AdmZip();
  const sampleJson = {
    'Data Source':
      'raw:com.google.heart_rate.bpm:com.titan.fastrack.reflex:Fastrack Smart:FT_38136::health_platform',
    'Data Points': [
      {
        fitValue: [{ value: { fpVal: 85 } }],
        originDataSourceId: '',
        endTimeNanos: 1732100000000000000,
        dataTypeName: 'com.google.heart_rate.bpm',
        startTimeNanos: 1732100000000000000,
      },
      {
        fitValue: [{ value: { fpVal: 85 } }],
        originDataSourceId: '',
        endTimeNanos: 1732100000000000000,
        dataTypeName: 'com.google.heart_rate.bpm',
        startTimeNanos: 1732100000000000000,
      },
    ],
  };
  zip.addFile('Takeout/Fit/All Data/heart_rate.json', Buffer.from(JSON.stringify(sampleJson)));
  zip.addFile('evil.json', Buffer.from('{}'));
  const evilEntry = zip.getEntry('evil.json');
  if (evilEntry) evilEntry.entryName = '../evil.json';

  const result = parseGoogleTakeoutZip(zip.toBuffer(), 'sample-takeout.zip', 'user-123');
  assert.equal(result.points.length, 1);
  assert.equal(result.points[0].metric, 'heart_rate');
  assert.equal(result.points[0].value, 85);
  assert.equal(result.points[0].unit, 'bpm');
  assert.equal(result.points[0].deviceName, 'Fastrack Smart (FT_38136)');
  assert.equal(result.report.duplicateRecords, 1);
  assert.ok(result.report.skippedReasons.some((s) => s.file === '../evil.json'));
});

test('parseGoogleTakeoutZip extracts nested CSV & JSON smartwatch files and rejects invalid readings', () => {
  const zip = new AdmZip();
  const csvContent = [
    'timestamp,heart_rate,spo2,steps,calories,sleep_hours,distance_km,device',
    '2025-02-10 08:30:00,74,98,6420,310,7.5,4.2,Fastrack Volt S1',
    '2025-02-11 09:00:00,450,115,-50,200,,1.0,Fastrack Volt S1', // invalid HR/SpO2/steps rejected, valid calories/distance kept
    'not-a-date,70,97,1000,100,6,1,Fastrack Volt S1', // invalid timestamp rejected
  ].join('\n');

  zip.addFile('Fastrack_Export/daily/health_summary.csv', Buffer.from(csvContent));
  zip.addFile(
    'Fastrack_Export/nested/spo2_readings.json',
    Buffer.from(
      JSON.stringify({
        deviceName: 'Fastrack Volt S1',
        records: [
          { timestamp: '2025-02-12T10:00:00Z', spo2: 99 },
          { timestamp: '2025-02-12T10:05:00Z', spo2: 140 }, // out of range
        ],
      }),
    ),
  );

  const result = parseGoogleTakeoutZip(zip.toBuffer(), 'fastrack-export.zip', 'user-456');

  assert.equal(result.report.filesProcessed, 2);
  assert.ok(result.points.length >= 8);
  assert.ok(result.report.invalidRecords >= 4);

  const sleepPt = result.points.find((p) => p.metric === 'sleep');
  assert.ok(sleepPt);
  assert.equal(sleepPt.value, 450); // 7.5 hours -> 450 min
  assert.equal(sleepPt.unit, 'min');

  const distPt = result.points.find((p) => p.metric === 'distance' && p.recordedAt.startsWith('2025-02-10'));
  assert.ok(distPt);
  assert.equal(distPt.value, 4200); // 4.2 km -> 4200 m
  assert.equal(distPt.deviceName, 'Fastrack Volt S1');
  assert.equal(result.points[0].provenance, 'fastrack_zip');
});
