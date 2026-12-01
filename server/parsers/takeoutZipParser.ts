import crypto from 'crypto';
import AdmZip from 'adm-zip';
import type {
  ImportReport,
  MetricCategory,
  NormalizedHealthRecord,
} from '../../src/types/health.ts';

export interface ParsedTakeoutPoint {
  metric: MetricCategory;
  metricLabel: string;
  value: number;
  unit: string;
  recordedAt: string;
  endTime: string | null;
  source: string;
  deviceName: string;
  dataTypeName: string;
  provenance: NormalizedHealthRecord['provenance'];
  recordHash: string;
  metadata: Record<string, unknown>;
}

export interface ParsedZipResult {
  points: ParsedTakeoutPoint[];
  report: ImportReport;
}

const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_ENTRIES = 2500;
const MAX_UNCOMPRESSED_BYTES = 500 * 1024 * 1024; // 500 MB

interface MetricSpec {
  metric: MetricCategory;
  label: string;
  unit: string;
}

const GOOGLE_FIT_METRIC_MAP: Record<string, MetricSpec> = {
  'com.google.heart_rate.bpm': { metric: 'heart_rate', label: 'Heart Rate', unit: 'bpm' },
  'com.google.oxygen_saturation': { metric: 'spo2', label: 'SpO2', unit: '%' },
  'com.google.step_count.delta': { metric: 'steps', label: 'Steps', unit: 'steps' },
  'com.google.step_count.cumulative': { metric: 'steps', label: 'Steps', unit: 'steps' },
  'com.google.distance.delta': { metric: 'distance', label: 'Distance', unit: 'm' },
  'com.google.calories.expended': { metric: 'calories', label: 'Calories', unit: 'kcal' },
  'com.google.active_minutes': { metric: 'active_minutes', label: 'Move Minutes', unit: 'min' },
  'com.google.heart_minutes': { metric: 'heart_points', label: 'Heart Points', unit: 'pts' },
  'com.google.weight': { metric: 'weight', label: 'Weight', unit: 'kg' },
  'com.google.height': { metric: 'height', label: 'Height', unit: 'm' },
  'com.google.speed': { metric: 'speed', label: 'Speed', unit: 'm/s' },
  'com.google.sleep.segment': { metric: 'sleep', label: 'Sleep', unit: 'min' },
  'com.google.blood_pressure': { metric: 'blood_pressure', label: 'Blood Pressure', unit: 'mmHg' },
};

function inferMetricFromType(dataTypeName: string, fileName: string): MetricSpec | null {
  const key = dataTypeName.trim().toLowerCase();
  if (GOOGLE_FIT_METRIC_MAP[key]) {
    return GOOGLE_FIT_METRIC_MAP[key];
  }
  if (
    key.includes('heart_rate') ||
    key.includes('heartrate') ||
    key === 'hr' ||
    key === 'bpm' ||
    key === 'pulse' ||
    key.includes('avg_hr') ||
    key.includes('resting_hr')
  ) {
    return { metric: 'heart_rate', label: 'Heart Rate', unit: 'bpm' };
  }
  if (
    key.includes('oxygen_saturation') ||
    key.includes('spo2') ||
    key.includes('blood_oxygen') ||
    key === 'o2'
  ) {
    return { metric: 'spo2', label: 'SpO2', unit: '%' };
  }
  if (key.includes('step_count') || key.includes('steps') || key === 'step') {
    return { metric: 'steps', label: 'Steps', unit: 'steps' };
  }
  if (key.includes('distance') || key === 'dist') {
    return { metric: 'distance', label: 'Distance', unit: 'm' };
  }
  if (key.includes('calorie') || key.includes('kcal') || key === 'energy') {
    return { metric: 'calories', label: 'Calories', unit: 'kcal' };
  }
  if (
    key.includes('active_minutes') ||
    key.includes('move_minutes') ||
    key.includes('exercise_minutes')
  ) {
    return { metric: 'active_minutes', label: 'Move Minutes', unit: 'min' };
  }
  if (key.includes('heart_minutes') || key.includes('heart_points')) {
    return { metric: 'heart_points', label: 'Heart Points', unit: 'pts' };
  }
  if (key.includes('weight')) return { metric: 'weight', label: 'Weight', unit: 'kg' };
  if (key.includes('height')) return { metric: 'height', label: 'Height', unit: 'm' };
  if (key.includes('speed')) return { metric: 'speed', label: 'Speed', unit: 'm/s' };
  if (
    key.includes('sleep') ||
    key.includes('deep_min') ||
    key.includes('light_min') ||
    key.includes('rem_min')
  ) {
    return { metric: 'sleep', label: 'Sleep', unit: 'min' };
  }

  const lowerFile = fileName.toLowerCase();
  if (lowerFile.includes('heart_rate') || lowerFile.includes('heartrate') || lowerFile.includes('/hr')) {
    return { metric: 'heart_rate', label: 'Heart Rate', unit: 'bpm' };
  }
  if (lowerFile.includes('oxygen') || lowerFile.includes('spo2')) {
    return { metric: 'spo2', label: 'SpO2', unit: '%' };
  }
  if (lowerFile.includes('step')) return { metric: 'steps', label: 'Steps', unit: 'steps' };
  if (lowerFile.includes('distance')) return { metric: 'distance', label: 'Distance', unit: 'm' };
  if (lowerFile.includes('calorie')) return { metric: 'calories', label: 'Calories', unit: 'kcal' };
  if (lowerFile.includes('weight')) return { metric: 'weight', label: 'Weight', unit: 'kg' };
  if (lowerFile.includes('speed')) return { metric: 'speed', label: 'Speed', unit: 'm/s' };
  if (lowerFile.includes('sleep')) return { metric: 'sleep', label: 'Sleep', unit: 'min' };

  if (key.startsWith('com.google.')) {
    const rawName = key.replace('com.google.', '').replace(/\./g, '_');
    const label = rawName
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    return { metric: rawName, label, unit: 'units' };
  }

  return null;
}

export function nanosToIsoString(nanosInput: unknown): string | null {
  if (nanosInput === null || nanosInput === undefined) return null;
  try {
    const str = String(nanosInput).trim();
    if (!/^\d+$/.test(str)) return null;
    const ns = BigInt(str);
    if (ns <= 0n) return null;
    const ms = Number(ns / 1_000_000n);
    if (!Number.isFinite(ms)) return null;
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString();
  } catch {
    return null;
  }
}

export function parseFlexibleTimestamp(input: unknown): string | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number' && Number.isFinite(input)) {
    // Nanoseconds (>= 1e17), Microseconds (>= 1e14), Milliseconds (>= 1e11), Seconds (>= 1e9)
    let ms = input;
    if (input >= 1e17) ms = Math.floor(input / 1e6);
    else if (input >= 1e14) ms = Math.floor(input / 1e3);
    else if (input >= 1e9 && input < 1e11) ms = input * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 2000 && d.getUTCFullYear() <= 2100) {
      return d.toISOString();
    }
    return null;
  }

  const str = String(input).trim();
  if (!str) return null;

  if (/^\d+$/.test(str)) {
    if (str.length >= 17) return nanosToIsoString(str);
    const num = Number(str);
    return parseFlexibleTimestamp(num);
  }

  // Handle DD/MM/YYYY [HH:mm[:ss]] or DD-MM-YYYY
  const dmyMatch = str.match(
    /^(\d{2})[/-](\d{2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (dmyMatch) {
    const [, dd, mm, yyyy, hh = '00', min = '00', ss = '00'] = dmyMatch;
    const isoCandidate = `${yyyy}-${mm}-${dd}T${hh.padStart(2, '0')}:${min}:${ss}Z`;
    const parsed = new Date(isoCandidate);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }

  // Standard ISO or YYYY-MM-DD HH:mm:ss
  const normalized = str.includes(' ') && !str.includes('T') ? str.replace(' ', 'T') : str;
  const parsed = new Date(normalized);
  if (
    !Number.isNaN(parsed.getTime()) &&
    parsed.getUTCFullYear() >= 2000 &&
    parsed.getUTCFullYear() <= 2100
  ) {
    return parsed.toISOString();
  }

  return null;
}

export function extractDeviceName(dataSource: string, originDataSourceId?: string): string {
  const candidates = [dataSource, originDataSourceId || ''].filter(Boolean);
  for (const src of candidates) {
    const parts = src
      .split(':')
      .map((p) => p.trim())
      .filter(Boolean);
    const meaningful = parts.filter(
      (p) =>
        p !== 'raw' &&
        p !== 'derived' &&
        p !== 'health_platform' &&
        !p.startsWith('com.google.') &&
        !p.startsWith('com.android.') &&
        !p.includes('merge_') &&
        !p.includes('overlay'),
    );
    const nonPkg = meaningful.filter((p) => !/^[a-z0-9_]+(\.[a-z0-9_]+){2,}$/i.test(p));
    if (nonPkg.length >= 2) {
      return `${nonPkg[0]} (${nonPkg[1]})`;
    }
    if (nonPkg.length === 1) {
      return nonPkg[0];
    }
    if (meaningful.length > 0) {
      return meaningful[meaningful.length - 1];
    }
  }
  return 'Google Fit Archive Device';
}

function detectDeviceFromStrings(hints: string[], fallback: string): string {
  const joined = hints.filter(Boolean).join(' ');
  if (/volt\s*s1/i.test(joined)) return 'Fastrack Volt S1';
  if (/fastrack/i.test(joined) && /reflex/i.test(joined)) return 'Fastrack Reflex Smartwatch';
  if (/fastrack/i.test(joined)) return 'Fastrack Smart World Watch';
  if (/titan/i.test(joined)) return 'Titan Smart Watch';
  return fallback;
}

function extractNumericValue(
  point: Record<string, unknown>,
  metric: MetricCategory,
): number | null {
  const fitValue = point.fitValue;
  if (Array.isArray(fitValue) && fitValue.length > 0) {
    const first = fitValue[0] as { value?: { fpVal?: number; intVal?: number } } | undefined;
    const valObj = first?.value;
    if (valObj) {
      if (typeof valObj.fpVal === 'number' && Number.isFinite(valObj.fpVal)) {
        if (metric === 'spo2' && valObj.fpVal > 0 && valObj.fpVal <= 1) {
          return Number((valObj.fpVal * 100).toFixed(2));
        }
        return Number(valObj.fpVal.toFixed(4));
      }
      if (typeof valObj.intVal === 'number' && Number.isFinite(valObj.intVal)) {
        if (metric === 'sleep' && point.startTimeNanos && point.endTimeNanos) {
          try {
            const startNs = BigInt(String(point.startTimeNanos));
            const endNs = BigInt(String(point.endTimeNanos));
            if (endNs > startNs) {
              return Number((Number(endNs - startNs) / 60_000_000_000).toFixed(2));
            }
          } catch {
            // fallback to intVal
          }
        }
        return valObj.intVal;
      }
    }
  }

  for (const key of [
    'value',
    'bpm',
    'heartRate',
    'heart_rate',
    'hr',
    'spo2',
    'percentage',
    'steps',
    'count',
    'calories',
    'kcal',
    'distance',
    'duration',
    'durationMinutes',
    'sleepMinutes',
    'minutes',
  ]) {
    const candidate = point[key];
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      if (metric === 'spo2' && candidate > 0 && candidate <= 1) {
        return Number((candidate * 100).toFixed(2));
      }
      return Number(candidate.toFixed(4));
    }
    if (typeof candidate === 'string' && candidate.trim() !== '') {
      const parsed = Number(candidate.trim());
      if (Number.isFinite(parsed)) {
        if (metric === 'spo2' && parsed > 0 && parsed <= 1) {
          return Number((parsed * 100).toFixed(2));
        }
        return Number(parsed.toFixed(4));
      }
    }
  }
  return null;
}

function isValidPhysiologicalValue(metric: MetricCategory, value: number): boolean {
  if (!Number.isFinite(value)) return false;
  if (metric === 'heart_rate') return value > 20 && value <= 260;
  if (metric === 'spo2') return value >= 40 && value <= 100;
  if (metric === 'steps') return value >= 0 && value <= 200_000;
  if (metric === 'calories') return value >= 0 && value <= 25_000;
  if (metric === 'distance') return value >= 0 && value <= 500_000;
  if (metric === 'sleep') return value > 0 && value <= 1440;
  if (metric === 'active_minutes') return value >= 0 && value <= 1440;
  if (metric === 'weight') return value > 10 && value <= 500;
  return value >= 0;
}

function parseCsvLines(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  // Detect separator from first line (, or ;)
  const firstLine = clean.split(/\r?\n/)[0] || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const delim = tabCount > commaCount && tabCount > semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);

  return rows;
}

export function validateZipSignature(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  const sig = buffer.readUInt32LE(0);
  return sig === 0x04034b50 || sig === 0x06054b50;
}

export function parseGoogleTakeoutZip(
  buffer: Buffer,
  archiveName: string,
  userId: string,
): ParsedZipResult {
  if (buffer.length > MAX_ARCHIVE_BYTES) {
    throw new Error(
      `Archive exceeds maximum allowed size of ${MAX_ARCHIVE_BYTES / (1024 * 1024)} MB.`,
    );
  }
  if (!validateZipSignature(buffer)) {
    throw new Error('Invalid file format. Uploaded file is not a valid ZIP archive.');
  }

  const zip = new AdmZip(buffer);
  const entries = zip.getEntries();

  if (entries.length > MAX_ENTRIES) {
    throw new Error(`ZIP archive contains too many entries (${entries.length} > ${MAX_ENTRIES}).`);
  }

  let totalUncompressed = 0;
  let filesDiscovered = 0;
  let filesProcessed = 0;
  let unsupportedFiles = 0;
  let emptyFiles = 0;
  let validRecords = 0;
  let invalidRecords = 0;

  const recordsByMetric: Record<string, number> = {};
  const recordsByDevice: Record<string, number> = {};
  const skippedReasons: Array<{ file: string; reason: string }> = [];
  const points: ParsedTakeoutPoint[] = [];
  const seenHashesInZip = new Set<string>();
  let duplicateInZip = 0;

  let minTimeIso: string | null = null;
  let maxTimeIso: string | null = null;
  const formatsSeen = new Set<string>();

  const pushPoint = (pt: Omit<ParsedTakeoutPoint, 'recordHash'> & { rawStartKey?: string; rawEndKey?: string }) => {
    const hashInput = [
      userId,
      pt.source,
      pt.metric,
      pt.rawStartKey || pt.recordedAt,
      pt.rawEndKey || pt.endTime || '',
      String(pt.value),
    ].join('|');
    const recordHash = crypto.createHash('sha256').update(hashInput).digest('hex');

    if (seenHashesInZip.has(recordHash)) {
      duplicateInZip++;
      return;
    }
    seenHashesInZip.add(recordHash);

    validRecords++;
    recordsByMetric[pt.metricLabel] = (recordsByMetric[pt.metricLabel] || 0) + 1;
    recordsByDevice[pt.deviceName] = (recordsByDevice[pt.deviceName] || 0) + 1;

    if (!minTimeIso || pt.recordedAt < minTimeIso) minTimeIso = pt.recordedAt;
    if (!maxTimeIso || pt.recordedAt > maxTimeIso) maxTimeIso = pt.recordedAt;

    points.push({
      metric: pt.metric,
      metricLabel: pt.metricLabel,
      value: pt.value,
      unit: pt.unit,
      recordedAt: pt.recordedAt,
      endTime: pt.endTime,
      source: pt.source,
      deviceName: pt.deviceName,
      dataTypeName: pt.dataTypeName,
      provenance: pt.provenance,
      recordHash,
      metadata: pt.metadata,
    });
  };

  for (const entry of entries) {
    const entryName = entry.entryName;

    if (
      entryName.includes('..') ||
      entryName.startsWith('/') ||
      entryName.startsWith('\\') ||
      entryName.includes('\0')
    ) {
      skippedReasons.push({ file: entryName, reason: 'Rejected unsafe path traversal entry' });
      continue;
    }

    const externalAttr = entry.header.attr;
    const unixMode = (externalAttr >>> 16) & 0xf000;
    if (unixMode === 0xa000) {
      skippedReasons.push({ file: entryName, reason: 'Rejected symbolic link entry' });
      continue;
    }

    if (entry.isDirectory) continue;
    // Skip macOS AppleDouble resource fork metadata files
    if (entryName.includes('__MACOSX/') || entryName.split('/').pop()?.startsWith('._')) {
      continue;
    }

    filesDiscovered++;

    const declaredSize = entry.header.size || 0;
    totalUncompressed += declaredSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Archive exceeds uncompressed size safety limit (500 MB).');
    }

    const lowerEntry = entryName.toLowerCase();
    const isJson = lowerEntry.endsWith('.json');
    const isCsv = lowerEntry.endsWith('.csv') || lowerEntry.endsWith('.tsv');

    if (!isJson && !isCsv) {
      unsupportedFiles++;
      if (skippedReasons.length < 30) {
        skippedReasons.push({ file: entryName, reason: 'Non-JSON/CSV file skipped' });
      }
      continue;
    }

    let rawText = '';
    try {
      const dataBuf = entry.getData();
      totalUncompressed += Math.max(0, dataBuf.length - declaredSize);
      if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
        throw new Error('Archive exceeds uncompressed size safety limit (500 MB).');
      }
      rawText = dataBuf.toString('utf-8').trim();
    } catch (err) {
      unsupportedFiles++;
      if (skippedReasons.length < 30) {
        skippedReasons.push({
          file: entryName,
          reason: err instanceof Error ? err.message : 'Unable to decompress entry',
        });
      }
      continue;
    }

    if (!rawText) {
      emptyFiles++;
      if (skippedReasons.length < 30) {
        skippedReasons.push({ file: entryName, reason: 'Empty data file' });
      }
      continue;
    }

    // -------------------------------------------------------------------------
    // CSV / TSV Smartwatch & Fastrack Smart World Parser
    // -------------------------------------------------------------------------
    if (isCsv) {
      const rows = parseCsvLines(rawText);
      if (rows.length < 2) {
        emptyFiles++;
        if (skippedReasons.length < 30) {
          skippedReasons.push({ file: entryName, reason: 'CSV contains header only or no data rows' });
        }
        continue;
      }

      const headers = rows[0].map((h) => h.trim());
      const lowerHeaders = headers.map((h) => h.toLowerCase().replace(/\s+/g, '_'));

      const timeColIdx = lowerHeaders.findIndex((h) =>
        [
          'timestamp',
          'recorded_at',
          'recordedat',
          'datetime',
          'date_time',
          'start_time',
          'starttime',
          'measure_time',
          'create_time',
          'time',
          'date',
          'day',
        ].includes(h),
      );
      const dateOnlyIdx = lowerHeaders.findIndex((h) => h === 'date' || h === 'day');
      const timeOnlyIdx = lowerHeaders.findIndex((h) => h === 'time');
      const deviceColIdx = lowerHeaders.findIndex((h) =>
        ['device', 'device_name', 'devicename', 'model', 'watch_model', 'source'].includes(h),
      );
      const metricColIdx = lowerHeaders.findIndex((h) =>
        ['metric', 'metric_type', 'type', 'category'].includes(h),
      );
      const valueColIdx = lowerHeaders.findIndex((h) => ['value', 'reading', 'val', 'avg'].includes(h));
      const unitColIdx = lowerHeaders.findIndex((h) => ['unit', 'units'].includes(h));

      const isFastrackHint = /fastrack|volt|titan/i.test(`${archiveName} ${entryName} ${headers.join(' ')}`);
      formatsSeen.add(isFastrackHint ? 'fastrack_smart_world' : 'smartwatch_csv');

      // Identify wide metric columns
      const wideMetricCols: Array<{ idx: number; header: string; spec: MetricSpec; scaleKmToM?: boolean; scaleHrToMin?: boolean }> = [];
      for (let c = 0; c < lowerHeaders.length; c++) {
        if (c === timeColIdx || c === dateOnlyIdx || c === timeOnlyIdx || c === deviceColIdx || c === unitColIdx) {
          continue;
        }
        const h = lowerHeaders[c];
        if (['id', 'user_id', 'notes', 'end_time', 'endtime', 'timezone', 'stage'].includes(h)) {
          continue;
        }
        const spec = inferMetricFromType(h, entryName);
        if (spec) {
          wideMetricCols.push({
            idx: c,
            header: headers[c],
            spec,
            scaleKmToM: spec.metric === 'distance' && (h.includes('km') || h.includes('kilometer')),
            scaleHrToMin: spec.metric === 'sleep' && (h.includes('hour') || h.includes('_hr') || h.endsWith('(h)')),
          });
        }
      }

      if (timeColIdx === -1 && dateOnlyIdx === -1) {
        unsupportedFiles++;
        if (skippedReasons.length < 30) {
          skippedReasons.push({ file: entryName, reason: 'CSV lacks recognizable date/timestamp column' });
        }
        continue;
      }

      if (wideMetricCols.length === 0 && (metricColIdx === -1 || valueColIdx === -1)) {
        unsupportedFiles++;
        if (skippedReasons.length < 30) {
          skippedReasons.push({ file: entryName, reason: 'CSV lacks recognizable health metric columns' });
        }
        continue;
      }

      filesProcessed++;
      const fallbackDevice = detectDeviceFromStrings(
        [archiveName, entryName],
        'Smartwatch ZIP Archive',
      );
      const defaultProvenance: NormalizedHealthRecord['provenance'] = isFastrackHint
        ? 'fastrack_zip'
        : 'smartwatch_zip';

      for (let rIdx = 1; rIdx < rows.length; rIdx++) {
        const cols = rows[rIdx];
        if (!cols || cols.length === 0) continue;

        let rawTs = timeColIdx >= 0 ? cols[timeColIdx] : '';
        if (dateOnlyIdx >= 0 && timeOnlyIdx >= 0 && cols[dateOnlyIdx] && cols[timeOnlyIdx] && dateOnlyIdx !== timeOnlyIdx) {
          rawTs = `${cols[dateOnlyIdx]} ${cols[timeOnlyIdx]}`;
        }
        const recordedAt = parseFlexibleTimestamp(rawTs);
        if (!recordedAt) {
          invalidRecords++;
          continue;
        }

        const rowDevice =
          deviceColIdx >= 0 && cols[deviceColIdx]
            ? cols[deviceColIdx]
            : fallbackDevice;

        // Case 1: Narrow schema (metric, value, [unit])
        if (metricColIdx >= 0 && valueColIdx >= 0) {
          const metricStr = cols[metricColIdx] || '';
          const spec = inferMetricFromType(metricStr, entryName);
          const numVal = Number(cols[valueColIdx]);
          if (!spec || !Number.isFinite(numVal)) {
            invalidRecords++;
            continue;
          }
          let normalizedVal = numVal;
          const unitCell = unitColIdx >= 0 ? (cols[unitColIdx] || '').toLowerCase() : '';
          if (spec.metric === 'distance' && unitCell === 'km') normalizedVal = numVal * 1000;
          if (spec.metric === 'sleep' && (unitCell === 'h' || unitCell === 'hr' || unitCell === 'hrs' || unitCell === 'hours')) {
            normalizedVal = numVal * 60;
          }
          if (!isValidPhysiologicalValue(spec.metric, normalizedVal)) {
            invalidRecords++;
            continue;
          }
          pushPoint({
            metric: spec.metric,
            metricLabel: spec.label,
            value: Number(normalizedVal.toFixed(4)),
            unit: spec.unit,
            recordedAt,
            endTime: null,
            source: `${isFastrackHint ? 'Fastrack Smart World ZIP' : 'Smartwatch CSV'}:${entryName}`,
            deviceName: rowDevice,
            dataTypeName: metricStr || spec.metric,
            provenance: defaultProvenance,
            metadata: { archiveFile: entryName, row: rIdx + 1 },
          });
          continue;
        }

        // Case 2: Wide multi-column CSV row
        for (const mc of wideMetricCols) {
          const cell = cols[mc.idx];
          if (cell === undefined || cell === '' || cell === '-' || cell.toLowerCase() === 'null' || cell.toLowerCase() === 'na') {
            continue;
          }
          const rawNum = Number(cell);
          if (!Number.isFinite(rawNum)) {
            invalidRecords++;
            continue;
          }
          let val = rawNum;
          if (mc.scaleKmToM) val = rawNum * 1000;
          if (mc.scaleHrToMin) val = rawNum * 60;
          if (!isValidPhysiologicalValue(mc.spec.metric, val)) {
            invalidRecords++;
            continue;
          }

          pushPoint({
            metric: mc.spec.metric,
            metricLabel: mc.spec.label,
            value: Number(val.toFixed(4)),
            unit: mc.spec.unit,
            recordedAt,
            endTime: null,
            source: `${isFastrackHint ? 'Fastrack Smart World ZIP' : 'Smartwatch CSV'}:${entryName}`,
            deviceName: rowDevice,
            dataTypeName: mc.header,
            provenance: defaultProvenance,
            metadata: { archiveFile: entryName, column: mc.header, row: rIdx + 1 },
          });
        }
      }
      continue;
    }

    // -------------------------------------------------------------------------
    // JSON Parser (Google Takeout + Health Connect + Generic / Fastrack JSON)
    // -------------------------------------------------------------------------
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText.replace(/^\uFEFF/, ''));
    } catch {
      unsupportedFiles++;
      if (skippedReasons.length < 30) {
        skippedReasons.push({ file: entryName, reason: 'Malformed JSON content' });
      }
      continue;
    }

    if (!parsedJson || typeof parsedJson !== 'object') {
      emptyFiles++;
      continue;
    }

    // Branch A: Google Takeout / Google Fit Data Points
    const rootObj = !Array.isArray(parsedJson) ? (parsedJson as Record<string, unknown>) : null;
    const takeoutPoints = rootObj
      ? Array.isArray(rootObj['Data Points'])
        ? (rootObj['Data Points'] as Array<Record<string, unknown>>)
        : Array.isArray(rootObj.dataPoints)
          ? (rootObj.dataPoints as Array<Record<string, unknown>>)
          : null
      : null;

    if (takeoutPoints) {
      if (takeoutPoints.length === 0) {
        emptyFiles++;
        if (skippedReasons.length < 30) {
          skippedReasons.push({ file: entryName, reason: 'Data Points array is empty' });
        }
        continue;
      }

      filesProcessed++;
      formatsSeen.add('google_takeout');
      const fileDataSource = String(rootObj!['Data Source'] || rootObj!.dataSource || entryName);

      for (const pt of takeoutPoints) {
        if (!pt || typeof pt !== 'object') {
          invalidRecords++;
          continue;
        }

        const dataTypeName = String(pt.dataTypeName || '');
        const spec = inferMetricFromType(dataTypeName, entryName);
        if (!spec) {
          invalidRecords++;
          continue;
        }

        const recordedAt = nanosToIsoString(pt.startTimeNanos ?? pt.endTimeNanos);
        if (!recordedAt) {
          invalidRecords++;
          continue;
        }
        const endTime = nanosToIsoString(pt.endTimeNanos);

        const value = extractNumericValue(pt, spec.metric);
        if (value === null || !isValidPhysiologicalValue(spec.metric, value)) {
          invalidRecords++;
          continue;
        }

        const originSource = String(pt.originDataSourceId || '');
        const sourceStr = originSource || fileDataSource;
        const deviceName = extractDeviceName(fileDataSource, originSource);

        pushPoint({
          metric: spec.metric,
          metricLabel: spec.label,
          value,
          unit: spec.unit,
          recordedAt,
          endTime,
          source: sourceStr,
          deviceName,
          dataTypeName: dataTypeName || spec.metric,
          provenance: 'google_takeout',
          rawStartKey: String(pt.startTimeNanos || recordedAt),
          rawEndKey: String(pt.endTimeNanos || ''),
          metadata: {
            archiveFile: entryName,
            startTimeNanos: pt.startTimeNanos ? String(pt.startTimeNanos) : undefined,
            endTimeNanos: pt.endTimeNanos ? String(pt.endTimeNanos) : undefined,
          },
        });
      }
      continue;
    }

    // Branch B: Generic Smartwatch / Fastrack Smart World JSON arrays or nested collections
    const candidateArrays: Array<{ keyHint: string; items: Array<Record<string, unknown>> }> = [];
    if (Array.isArray(parsedJson)) {
      candidateArrays.push({
        keyHint: entryName,
        items: parsedJson.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object')),
      });
    } else if (rootObj) {
      for (const [k, v] of Object.entries(rootObj)) {
        if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'object') {
          candidateArrays.push({
            keyHint: `${entryName} ${k}`,
            items: v.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object')),
          });
        }
      }
    }

    if (candidateArrays.length === 0) {
      unsupportedFiles++;
      if (skippedReasons.length < 30) {
        skippedReasons.push({
          file: entryName,
          reason: 'JSON structure does not contain recognized health record arrays',
        });
      }
      continue;
    }

    let extractedAnyInFile = false;
    const isFastrackHint = /fastrack|volt|titan/i.test(`${archiveName} ${entryName} ${rawText.slice(0, 500)}`);
    const rootDeviceHint = rootObj
      ? String(rootObj.deviceName || rootObj.device || rootObj.model || rootObj.watchModel || '')
      : '';
    const defaultDevice =
      rootDeviceHint.trim() ||
      detectDeviceFromStrings([archiveName, entryName, rawText.slice(0, 500)], 'Smartwatch ZIP Archive');
    const provenance: NormalizedHealthRecord['provenance'] = isFastrackHint
      ? 'fastrack_zip'
      : 'smartwatch_zip';

    for (const group of candidateArrays) {
      for (const row of group.items) {
        const tsRaw =
          row.recordedAt ??
          row.recorded_at ??
          row.timestamp ??
          row.time ??
          row.startTime ??
          row.start_time ??
          row.measureTime ??
          row.measure_time ??
          row.date ??
          row.day;
        const recordedAt = parseFlexibleTimestamp(tsRaw);
        if (!recordedAt) {
          invalidRecords++;
          continue;
        }
        const endTime = parseFlexibleTimestamp(row.endTime ?? row.end_time);
        const rowDevice = String(
          row.deviceName || row.device_name || row.device || row.model || defaultDevice,
        ).trim() || defaultDevice;

        const explicitMetric = String(
          row.metric || row.metricType || row.metric_type || row.dataTypeName || row.type || '',
        );

        if (explicitMetric) {
          const spec = inferMetricFromType(explicitMetric, group.keyHint);
          const val = extractNumericValue(row, spec?.metric || 'unknown');
          if (spec && val !== null && isValidPhysiologicalValue(spec.metric, val)) {
            extractedAnyInFile = true;
            pushPoint({
              metric: spec.metric,
              metricLabel: spec.label,
              value: val,
              unit: spec.unit,
              recordedAt,
              endTime,
              source: `${isFastrackHint ? 'Fastrack Smart World ZIP' : 'Smartwatch JSON'}:${entryName}`,
              deviceName: rowDevice,
              dataTypeName: explicitMetric,
              provenance,
              metadata: { archiveFile: entryName },
            });
            continue;
          }
        }

        // Otherwise inspect known metric properties on the object
        let matchedMetricField = false;
        for (const [fieldKey, fieldVal] of Object.entries(row)) {
          if (
            [
              'id',
              'timestamp',
              'recordedAt',
              'recorded_at',
              'time',
              'startTime',
              'endTime',
              'date',
              'day',
              'device',
              'deviceName',
              'model',
              'source',
              'unit',
            ].includes(fieldKey)
          ) {
            continue;
          }
          const spec = inferMetricFromType(fieldKey, group.keyHint);
          if (!spec) continue;
          const numVal = typeof fieldVal === 'number' ? fieldVal : Number(fieldVal);
          if (!Number.isFinite(numVal)) continue;

          let normalizedVal = numVal;
          if (spec.metric === 'spo2' && normalizedVal > 0 && normalizedVal <= 1) {
            normalizedVal = Number((normalizedVal * 100).toFixed(2));
          }
          if (!isValidPhysiologicalValue(spec.metric, normalizedVal)) {
            invalidRecords++;
            continue;
          }
          matchedMetricField = true;
          extractedAnyInFile = true;
          pushPoint({
            metric: spec.metric,
            metricLabel: spec.label,
            value: Number(normalizedVal.toFixed(4)),
            unit: spec.unit,
            recordedAt,
            endTime,
            source: `${isFastrackHint ? 'Fastrack Smart World ZIP' : 'Smartwatch JSON'}:${entryName}`,
            deviceName: rowDevice,
            dataTypeName: fieldKey,
            provenance,
            metadata: { archiveFile: entryName, field: fieldKey },
          });
        }

        if (!matchedMetricField && !explicitMetric) {
          // Try single value inferred from file/group key name
          const inferredSpec = inferMetricFromType(group.keyHint, entryName);
          const val = inferredSpec ? extractNumericValue(row, inferredSpec.metric) : null;
          if (inferredSpec && val !== null && isValidPhysiologicalValue(inferredSpec.metric, val)) {
            extractedAnyInFile = true;
            pushPoint({
              metric: inferredSpec.metric,
              metricLabel: inferredSpec.label,
              value: val,
              unit: inferredSpec.unit,
              recordedAt,
              endTime,
              source: `${isFastrackHint ? 'Fastrack Smart World ZIP' : 'Smartwatch JSON'}:${entryName}`,
              deviceName: rowDevice,
              dataTypeName: inferredSpec.metric,
              provenance,
              metadata: { archiveFile: entryName },
            });
          }
        }
      }
    }

    if (extractedAnyInFile) {
      filesProcessed++;
      formatsSeen.add(isFastrackHint ? 'fastrack_smart_world' : 'smartwatch_json');
    } else {
      unsupportedFiles++;
      if (skippedReasons.length < 30) {
        skippedReasons.push({ file: entryName, reason: 'No valid health measurements found in JSON' });
      }
    }
  }

  const detectedFormat =
    formatsSeen.size > 1
      ? 'mixed_health_archive'
      : formatsSeen.values().next().value || 'unknown';

  const primaryDevice = Object.keys(recordsByDevice)[0] || undefined;
  const archiveSource =
    detectedFormat === 'google_takeout'
      ? 'Google Takeout ZIP'
      : detectedFormat === 'fastrack_smart_world'
        ? 'Fastrack Smart World ZIP'
        : 'Smartwatch ZIP Archive';

  return {
    points,
    report: {
      id: crypto.randomUUID(),
      archiveName,
      importedAt: new Date().toISOString(),
      detectedFormat,
      archiveSource,
      deviceModel: primaryDevice,
      filesDiscovered,
      filesProcessed,
      unsupportedFiles,
      emptyFiles,
      validRecords,
      importedRecords: points.length,
      duplicateRecords: duplicateInZip,
      invalidRecords,
      recordsByMetric,
      recordsByDevice,
      dateRange: {
        start: minTimeIso,
        end: maxTimeIso,
      },
      skippedReasons,
    },
  };
}
