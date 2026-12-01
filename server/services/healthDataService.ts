import crypto from 'crypto';
import { getSupabaseAdmin } from '../database/supabase.ts';
import { discoverExistingSchema, type DiscoveredSchema, type TableMapping } from './schemaInspector.ts';
import type {
  DeviceConnectionInfo,
  ExperimentRecord,
  ImportReport,
  MetricCategory,
  MetricSummaryCard,
  NormalizedHealthRecord,
  UserProfile,
} from '../../src/types/health.ts';
import type { ParsedTakeoutPoint } from '../parsers/takeoutZipParser.ts';

const METRIC_LABELS: Record<string, { label: string; defaultUnit: string }> = {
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
  if (s.includes('heart_rate') || s === 'hr' || s === 'bpm' || s === 'heart rate') return 'heart_rate';
  if (s.includes('spo2') || s.includes('oxygen')) return 'spo2';
  if (s.includes('step')) return 'steps';
  if (s.includes('distance')) return 'distance';
  if (s.includes('calor')) return 'calories';
  if (s.includes('sleep')) return 'sleep';
  if (s.includes('active_min') || s.includes('move_min')) return 'active_minutes';
  if (s.includes('heart_point') || s.includes('heart_min')) return 'heart_points';
  if (s.includes('weight')) return 'weight';
  if (s.includes('height')) return 'height';
  if (s.includes('speed')) return 'speed';
  return s || 'unknown';
}

function getCol(map: TableMapping, logical: string, fallback?: string): string | null {
  return map.columns[logical] || fallback || null;
}

function normalizeRowToHealthRecord(row: Record<string, unknown>, map: TableMapping): NormalizedHealthRecord {
  const rawMetric = String(
    row[map.columns.metric || 'metric_type'] ??
      row[map.columns.dataTypeName || 'data_type_name'] ??
      'unknown',
  );
  const metric = normalizeMetricKey(rawMetric);
  const meta = METRIC_LABELS[metric];

  const sourceRaw = String(row[map.columns.source || 'source'] ?? 'Supabase Record');
  const deviceRaw = String(row[map.columns.deviceName || 'device_name'] ?? '').trim();
  const provenanceRaw = String(row[map.columns.provenance || 'provenance'] ?? '').toLowerCase();

  let provenance: NormalizedHealthRecord['provenance'] = 'unknown';
  if (provenanceRaw.includes('takeout') || provenanceRaw.includes('google_fit') || sourceRaw.includes('health_platform')) {
    provenance = 'google_takeout';
  } else if (provenanceRaw.includes('esp32') || provenanceRaw.includes('max30102') || sourceRaw.toLowerCase().includes('esp32')) {
    provenance = 'esp32_sensor';
  } else if (provenanceRaw.includes('smartwatch') || provenanceRaw.includes('sync') || provenanceRaw.includes('health_connect')) {
    provenance = 'smartwatch_sync';
  } else if (row[map.columns.batchId || 'batch_id']) {
    provenance = 'google_takeout';
  }

  return {
    id: String(row[map.columns.id || 'id'] ?? crypto.randomUUID()),
    userId: String(row[map.columns.userId || 'user_id'] ?? ''),
    metric,
    metricLabel: String(row[map.columns.metricLabel || 'metric_label'] ?? meta?.label ?? rawMetric),
    value: Number(row[map.columns.value || 'value'] ?? 0),
    unit: String(row[map.columns.unit || 'unit'] ?? meta?.defaultUnit ?? ''),
    recordedAt: String(row[map.columns.recordedAt || 'recorded_at'] ?? new Date().toISOString()),
    endTime: row[map.columns.endTime || 'end_time'] ? String(row[map.columns.endTime || 'end_time']) : null,
    source: sourceRaw,
    deviceName: deviceRaw || (provenance === 'esp32_sensor' ? 'ESP32 + MAX30102' : 'Connected Device'),
    dataTypeName: row[map.columns.dataTypeName || 'data_type_name']
      ? String(row[map.columns.dataTypeName || 'data_type_name'])
      : undefined,
    provenance,
    batchId: row[map.columns.batchId || 'batch_id'] ? String(row[map.columns.batchId || 'batch_id']) : null,
    recordHash: row[map.columns.recordHash || 'record_hash']
      ? String(row[map.columns.recordHash || 'record_hash'])
      : undefined,
  };
}

export async function getUserProfile(userId: string, email: string): Promise<UserProfile | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const schema = await discoverExistingSchema();

  if (schema.profiles) {
    const map = schema.profiles;
    const idCol = map.columns.userId || map.columns.id || 'id';
    const { data, error } = await admin.from(map.tableName).select('*').eq(idCol, userId).maybeSingle();
    if (!error && data) {
      const r = data as Record<string, unknown>;
      return {
        id: userId,
        email: String(r[map.columns.email || 'email'] ?? email),
        fullName: String(r[map.columns.fullName || 'full_name'] ?? ''),
        age: r[map.columns.age || 'age'] != null ? Number(r[map.columns.age || 'age']) : null,
        gender: r[map.columns.gender || 'gender'] ? String(r[map.columns.gender || 'gender']) : null,
        heightCm: r[map.columns.heightCm || 'height_cm'] != null ? Number(r[map.columns.heightCm || 'height_cm']) : null,
        weightKg: r[map.columns.weightKg || 'weight_kg'] != null ? Number(r[map.columns.weightKg || 'weight_kg']) : null,
        dailyStepGoal:
          r[map.columns.dailyStepGoal || 'daily_step_goal'] != null
            ? Number(r[map.columns.dailyStepGoal || 'daily_step_goal'])
            : null,
        sleepGoalHours:
          r[map.columns.sleepGoalHours || 'sleep_goal_hours'] != null
            ? Number(r[map.columns.sleepGoalHours || 'sleep_goal_hours'])
            : null,
        timezone: r[map.columns.timezone || 'timezone'] ? String(r[map.columns.timezone || 'timezone']) : null,
        onboardingCompleted: Boolean(r[map.columns.onboardingCompleted || 'onboarding_completed'] ?? Boolean(r[map.columns.fullName || 'full_name'])),
      };
    }
  }

  // Graceful fallback: load from auth.users user_metadata
  try {
    const { data: authUser } = await admin.auth.admin.getUserById(userId);
    if (authUser?.user) {
      const meta = (authUser.user.user_metadata || {}) as Record<string, unknown>;
      const fullName = String(meta.full_name || meta.fullName || '');
      return {
        id: userId,
        email: authUser.user.email || email,
        fullName,
        age: meta.age != null ? Number(meta.age) : null,
        gender: meta.gender ? String(meta.gender) : null,
        heightCm: meta.height_cm != null ? Number(meta.height_cm) : meta.heightCm != null ? Number(meta.heightCm) : null,
        weightKg: meta.weight_kg != null ? Number(meta.weight_kg) : meta.weightKg != null ? Number(meta.weightKg) : null,
        dailyStepGoal:
          meta.daily_step_goal != null
            ? Number(meta.daily_step_goal)
            : meta.dailyStepGoal != null
              ? Number(meta.dailyStepGoal)
              : null,
        sleepGoalHours:
          meta.sleep_goal_hours != null
            ? Number(meta.sleep_goal_hours)
            : meta.sleepGoalHours != null
              ? Number(meta.sleepGoalHours)
              : null,
        timezone: meta.timezone ? String(meta.timezone) : null,
        onboardingCompleted: Boolean(meta.onboarding_completed ?? meta.onboardingCompleted ?? Boolean(fullName)),
      };
    }
  } catch {
    // Ignore fallback inspection error
  }

  return null;
}

export async function upsertUserProfile(userId: string, email: string, input: Partial<UserProfile>): Promise<UserProfile> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error('Supabase admin client is not configured');
  const schema = await discoverExistingSchema();

  if (schema.profiles) {
    const map = schema.profiles;
    const payload: Record<string, unknown> = {};
    const idCol = map.columns.id || 'id';
    payload[idCol] = userId;
    if (map.columns.userId && map.columns.userId !== idCol) payload[map.columns.userId] = userId;
    if (map.columns.email) payload[map.columns.email] = email;
    if (map.columns.fullName && input.fullName !== undefined) payload[map.columns.fullName] = input.fullName;
    if (map.columns.age && input.age !== undefined) payload[map.columns.age] = input.age;
    if (map.columns.gender && input.gender !== undefined) payload[map.columns.gender] = input.gender;
    if (map.columns.heightCm && input.heightCm !== undefined) payload[map.columns.heightCm] = input.heightCm;
    if (map.columns.weightKg && input.weightKg !== undefined) payload[map.columns.weightKg] = input.weightKg;
    if (map.columns.dailyStepGoal && input.dailyStepGoal !== undefined) payload[map.columns.dailyStepGoal] = input.dailyStepGoal;
    if (map.columns.sleepGoalHours && input.sleepGoalHours !== undefined) payload[map.columns.sleepGoalHours] = input.sleepGoalHours;
    if (map.columns.timezone && input.timezone !== undefined) payload[map.columns.timezone] = input.timezone;
    if (map.columns.onboardingCompleted && input.onboardingCompleted !== undefined) {
      payload[map.columns.onboardingCompleted] = input.onboardingCompleted;
    }
    if (map.columns.updatedAt) payload[map.columns.updatedAt] = new Date().toISOString();

    const { error } = await admin.from(map.tableName).upsert(payload, { onConflict: idCol });
    if (error) throw new Error(error.message);
  }

  // Also sync profile fields to auth user_metadata
  try {
    await admin.auth.admin.updateUserById(userId, {
      user_metadata: {
        fullName: input.fullName,
        full_name: input.fullName,
        age: input.age,
        gender: input.gender,
        heightCm: input.heightCm,
        height_cm: input.heightCm,
        weightKg: input.weightKg,
        weight_kg: input.weightKg,
        dailyStepGoal: input.dailyStepGoal,
        daily_step_goal: input.dailyStepGoal,
        sleepGoalHours: input.sleepGoalHours,
        sleep_goal_hours: input.sleepGoalHours,
        timezone: input.timezone,
        onboardingCompleted: input.onboardingCompleted ?? true,
        onboarding_completed: input.onboardingCompleted ?? true,
      },
    });
  } catch {
    // metadata update best-effort
  }

  const saved = await getUserProfile(userId, email);
  if (!saved) {
    return {
      id: userId,
      email,
      fullName: input.fullName || '',
      ...input,
    };
  }
  return saved;
}

export interface HealthQueryOptions {
  startDate?: string;
  endDate?: string;
  metric?: string;
  device?: string;
  batchId?: string;
  takeoutOnly?: boolean;
  limit?: number;
}

export async function queryHealthRecords(
  userId: string,
  options: HealthQueryOptions = {},
): Promise<NormalizedHealthRecord[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const schema = await discoverExistingSchema();
  if (!schema.healthRecords) return [];

  const map = schema.healthRecords;
  const userCol = map.columns.userId || 'user_id';
  const timeCol = map.columns.recordedAt || 'recorded_at';

  let query = admin
    .from(map.tableName)
    .select('*')
    .eq(userCol, userId)
    .order(timeCol, { ascending: false })
    .limit(options.limit ?? 2000);

  if (options.startDate) query = query.gte(timeCol, options.startDate);
  if (options.endDate) query = query.lte(timeCol, options.endDate);
  if (options.batchId && map.columns.batchId) {
    query = query.eq(map.columns.batchId, options.batchId);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  if (!data) return [];

  let records = (data as Array<Record<string, unknown>>).map((row) => normalizeRowToHealthRecord(row, map));

  if (options.takeoutOnly) {
    records = records.filter((r) => r.provenance === 'google_takeout');
  }
  if (options.metric && options.metric !== 'all') {
    const targetMetric = normalizeMetricKey(options.metric);
    records = records.filter((r) => r.metric === targetMetric);
  }
  if (options.device && options.device !== 'all') {
    records = records.filter((r) => r.deviceName === options.device);
  }

  return records;
}

/**
 * Fetches all records for the current user from the health_records table
 * using range-based pagination to bypass PostgREST's 1,000-row per-request limit.
 */
export async function fetchAllUserHealthRecords(
  userId: string,
  options: Omit<HealthQueryOptions, 'limit'> = {},
): Promise<NormalizedHealthRecord[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const schema = await discoverExistingSchema();
  if (!schema.healthRecords) return [];

  const map = schema.healthRecords;
  const userCol = map.columns.userId || 'user_id';
  const timeCol = map.columns.recordedAt || 'recorded_at';
  const idCol = map.columns.id || 'id';

  const PAGE_SIZE = 1000;
  const MAX_PAGES = 200; // Safety cap up to 200,000 records
  const allRows: Array<Record<string, unknown>> = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let query = admin
      .from(map.tableName)
      .select('*')
      .eq(userCol, userId)
      .order(timeCol, { ascending: false })
      .order(idCol, { ascending: false })
      .range(from, to);

    if (options.startDate) query = query.gte(timeCol, options.startDate);
    if (options.endDate) query = query.lte(timeCol, options.endDate);
    if (options.batchId && map.columns.batchId) {
      query = query.eq(map.columns.batchId, options.batchId);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;

    allRows.push(...(data as Array<Record<string, unknown>>));
    if (data.length < PAGE_SIZE) break;
  }

  let records = allRows.map((row) => normalizeRowToHealthRecord(row, map));

  if (options.takeoutOnly) {
    records = records.filter((r) => r.provenance === 'google_takeout');
  }
  if (options.metric && options.metric !== 'all') {
    const targetMetric = normalizeMetricKey(options.metric);
    records = records.filter((r) => r.metric === targetMetric);
  }
  if (options.device && options.device !== 'all') {
    records = records.filter((r) => r.deviceName === options.device);
  }

  return records;
}

export function buildMetricSummaries(records: NormalizedHealthRecord[]): MetricSummaryCard[] {
  const grouped = new Map<string, NormalizedHealthRecord[]>();
  for (const r of records) {
    const list = grouped.get(r.metric) || [];
    list.push(r);
    grouped.set(r.metric, list);
  }

  const summaries: MetricSummaryCard[] = [];
  for (const [metric, list] of grouped.entries()) {
    // list is ordered newest first
    const sorted = [...list].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
    const latest = sorted[0];
    const values = sorted.map((x) => x.value).filter((v) => Number.isFinite(v));
    if (values.length === 0) continue;

    const sum = values.reduce((acc, v) => acc + v, 0);
    const avg = sum / values.length;
    const min = Math.min(...values);
    const max = Math.max(...values);

    // Compare recent 7 days vs prior 7 days if timestamps allow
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
        changePercent = Number((((recentAvg - previousPeriodAvg) / previousPeriodAvg) * 100).toFixed(1));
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
      previousPeriodAvg: previousPeriodAvg !== null ? Number(previousPeriodAvg.toFixed(2)) : null,
      changePercent,
      provenance: latest.provenance,
    });
  }

  return summaries;
}

export async function getUserDevices(userId: string): Promise<DeviceConnectionInfo[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const schema = await discoverExistingSchema();

  const devicesMap = new Map<string, DeviceConnectionInfo>();

  // 1. Read explicit devices table if present
  if (schema.devices) {
    const map = schema.devices;
    const userCol = map.columns.userId || 'user_id';
    const { data } = await admin.from(map.tableName).select('*').eq(userCol, userId);
    for (const row of (data || []) as Array<Record<string, unknown>>) {
      const name = String(row[map.columns.deviceName || 'device_name'] ?? 'Unknown Device');
      devicesMap.set(name, {
        id: String(row[map.columns.id || 'id'] ?? name),
        deviceName: name,
        deviceType: (String(row[map.columns.deviceType || 'device_type'] ?? 'smartwatch') as DeviceConnectionInfo['deviceType']),
        connectionMode: (String(row[map.columns.connectionMode || 'connection_mode'] ?? 'historical_import') as DeviceConnectionInfo['connectionMode']),
        status: String(row[map.columns.status || 'status'] ?? 'connected'),
        dataSource: String(row[map.columns.dataSource || 'data_source'] ?? ''),
        availableMetrics: Array.isArray(row[map.columns.availableMetrics || 'available_metrics'])
          ? (row[map.columns.availableMetrics || 'available_metrics'] as string[])
          : [],
        lastSyncAt: row[map.columns.lastSyncAt || 'last_sync_at']
          ? String(row[map.columns.lastSyncAt || 'last_sync_at'])
          : null,
        recordCount: 0,
      });
    }
  }

  // 2. Augment dynamically from genuine health records
  const records = await queryHealthRecords(userId, { limit: 1500 });
  for (const r of records) {
    const existing = devicesMap.get(r.deviceName);
    if (existing) {
      existing.recordCount += 1;
      if (!existing.availableMetrics.includes(r.metricLabel)) {
        existing.availableMetrics.push(r.metricLabel);
      }
      if (!existing.lastSyncAt || r.recordedAt > existing.lastSyncAt) {
        existing.lastSyncAt = r.recordedAt;
      }
    } else {
      devicesMap.set(r.deviceName, {
        id: crypto.createHash('md5').update(r.deviceName).digest('hex'),
        deviceName: r.deviceName,
        deviceType: r.provenance === 'esp32_sensor' ? 'esp32' : r.provenance === 'google_takeout' ? 'takeout' : 'smartwatch',
        connectionMode:
          r.provenance === 'esp32_sensor'
            ? 'live'
            : r.provenance === 'smartwatch_sync'
              ? 'periodic_sync'
              : 'historical_import',
        status: r.provenance === 'google_takeout' ? 'Archived Import' : 'Connected',
        dataSource: r.source,
        availableMetrics: [r.metricLabel],
        lastSyncAt: r.recordedAt,
        recordCount: 1,
      });
    }
  }

  return Array.from(devicesMap.values());
}

export async function saveTakeoutImport(
  userId: string,
  points: ParsedTakeoutPoint[],
  report: ImportReport,
): Promise<ImportReport> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error('Supabase admin client is not configured.');
  const schema = await discoverExistingSchema();
  if (!schema.healthRecords) {
    throw new Error('No health_records table found in Supabase. Run the additive health_records SQL in Database Setup.');
  }

  let batchId: string | null = null;
  if (schema.importBatches) {
    const bMap = schema.importBatches;
    const batchPayload: Record<string, unknown> = {};
    if (bMap.columns.userId) batchPayload[bMap.columns.userId] = userId;
    if (bMap.columns.archiveName) batchPayload[bMap.columns.archiveName] = report.archiveName;
    if (bMap.columns.importedAt) batchPayload[bMap.columns.importedAt] = report.importedAt;
    if (bMap.columns.filesDiscovered) batchPayload[bMap.columns.filesDiscovered] = report.filesDiscovered;
    if (bMap.columns.filesProcessed) batchPayload[bMap.columns.filesProcessed] = report.filesProcessed;
    if (bMap.columns.validRecords) batchPayload[bMap.columns.validRecords] = report.validRecords;
    if (bMap.columns.dateRangeStart) batchPayload[bMap.columns.dateRangeStart] = report.dateRange.start;
    if (bMap.columns.dateRangeEnd) batchPayload[bMap.columns.dateRangeEnd] = report.dateRange.end;
    if (bMap.columns.report) batchPayload[bMap.columns.report] = report;

    const { data: batchData, error: batchErr } = await admin
      .from(bMap.tableName)
      .insert(batchPayload)
      .select(bMap.columns.id || 'id')
      .single();

    if (!batchErr && batchData) {
      batchId = String((batchData as unknown as Record<string, unknown>)[bMap.columns.id || 'id']);
    }
  }

  const hMap = schema.healthRecords;
  const hashCol = hMap.columns.recordHash;
  const userCol = hMap.columns.userId || 'user_id';

  // Fetch existing hashes or composite keys for duplicate protection
  const existingKeys = new Set<string>();
  if (hashCol) {
    const { data: existingRows } = await admin
      .from(hMap.tableName)
      .select(hashCol)
      .eq(userCol, userId)
      .limit(50000);
    for (const row of (existingRows || []) as unknown as Array<Record<string, unknown>>) {
      if (row[hashCol]) existingKeys.add(String(row[hashCol]));
    }
  } else {
    const { data: existingRows } = await admin
      .from(hMap.tableName)
      .select(`${hMap.columns.metric || 'metric_type'},${hMap.columns.recordedAt || 'recorded_at'},${hMap.columns.value || 'value'}`)
      .eq(userCol, userId)
      .limit(20000);
    for (const row of (existingRows || []) as unknown as Array<Record<string, unknown>>) {
      const k = `${row[hMap.columns.metric || 'metric_type']}|${row[hMap.columns.recordedAt || 'recorded_at']}|${row[hMap.columns.value || 'value']}`;
      existingKeys.add(k);
    }
  }

  const rowsToInsert: Array<Record<string, unknown>> = [];
  let duplicateCount = report.duplicateRecords;

  for (const pt of points) {
    const dedupeKey = hashCol ? pt.recordHash : `${pt.metric}|${pt.recordedAt}|${pt.value}`;
    if (existingKeys.has(dedupeKey)) {
      duplicateCount++;
      continue;
    }
    existingKeys.add(dedupeKey);

    const row: Record<string, unknown> = {};
    row[userCol] = userId;
    if (hMap.columns.metric) row[hMap.columns.metric] = pt.metric;
    if (hMap.columns.metricLabel) row[hMap.columns.metricLabel] = pt.metricLabel;
    if (hMap.columns.value) row[hMap.columns.value] = pt.value;
    if (hMap.columns.unit) row[hMap.columns.unit] = pt.unit;
    if (hMap.columns.recordedAt) row[hMap.columns.recordedAt] = pt.recordedAt;
    if (hMap.columns.endTime && pt.endTime) row[hMap.columns.endTime] = pt.endTime;
    if (hMap.columns.source) row[hMap.columns.source] = pt.source;
    if (hMap.columns.deviceName) row[hMap.columns.deviceName] = pt.deviceName;
    if (hMap.columns.dataTypeName) row[hMap.columns.dataTypeName] = pt.dataTypeName;
    if (hMap.columns.provenance) row[hMap.columns.provenance] = pt.provenance;
    if (hMap.columns.batchId && batchId) row[hMap.columns.batchId] = batchId;
    if (hashCol) row[hashCol] = pt.recordHash;
    if (hMap.columns.metadata) row[hMap.columns.metadata] = pt.metadata;

    rowsToInsert.push(row);
  }

  let importedCount = 0;
  const CHUNK_SIZE = 250;
  for (let i = 0; i < rowsToInsert.length; i += CHUNK_SIZE) {
    const chunk = rowsToInsert.slice(i, i + CHUNK_SIZE);
    const { error: insertErr } = await admin.from(hMap.tableName).insert(chunk);
    if (insertErr) {
      throw new Error(`Failed inserting health records batch: ${insertErr.message}`);
    }
    importedCount += chunk.length;
  }

  const finalReport: ImportReport = {
    ...report,
    id: batchId || undefined,
    importedRecords: importedCount,
    duplicateRecords: duplicateCount,
  };

  // Update batch report totals & register detected devices
  if (schema.importBatches && batchId) {
    const bMap = schema.importBatches;
    const updateObj: Record<string, unknown> = {};
    if (bMap.columns.importedRecords) updateObj[bMap.columns.importedRecords] = importedCount;
    if (bMap.columns.duplicateRecords) updateObj[bMap.columns.duplicateRecords] = duplicateCount;
    if (bMap.columns.invalidRecords) updateObj[bMap.columns.invalidRecords] = report.invalidRecords;
    if (bMap.columns.report) updateObj[bMap.columns.report] = finalReport;
    await admin.from(bMap.tableName).update(updateObj).eq(bMap.columns.id || 'id', batchId);
  }

  if (schema.devices) {
    const dMap = schema.devices;
    for (const deviceName of Object.keys(report.recordsByDevice)) {
      const { data: existingDev } = await admin
        .from(dMap.tableName)
        .select('*')
        .eq(dMap.columns.userId || 'user_id', userId)
        .eq(dMap.columns.deviceName || 'device_name', deviceName)
        .maybeSingle();
      if (!existingDev) {
        const devPayload: Record<string, unknown> = {};
        devPayload[dMap.columns.userId || 'user_id'] = userId;
        if (dMap.columns.deviceName) devPayload[dMap.columns.deviceName] = deviceName;
        if (dMap.columns.deviceType) devPayload[dMap.columns.deviceType] = 'takeout';
        if (dMap.columns.connectionMode) devPayload[dMap.columns.connectionMode] = 'historical_import';
        if (dMap.columns.status) devPayload[dMap.columns.status] = 'Archived Import';
        if (dMap.columns.availableMetrics) {
          devPayload[dMap.columns.availableMetrics] = Object.keys(report.recordsByMetric);
        }
        if (dMap.columns.lastSyncAt) devPayload[dMap.columns.lastSyncAt] = new Date().toISOString();
        await admin.from(dMap.tableName).insert(devPayload);
      }
    }
  }

  return finalReport;
}

export async function getImportHistory(userId: string): Promise<ImportReport[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const schema = await discoverExistingSchema();
  if (!schema.importBatches) return [];

  const map = schema.importBatches;
  const { data, error } = await admin
    .from(map.tableName)
    .select('*')
    .eq(map.columns.userId || 'user_id', userId)
    .order(map.columns.importedAt || 'imported_at', { ascending: false })
    .limit(50);

  if (error || !data) return [];

  return (data as Array<Record<string, unknown>>).map((row) => {
    const repJson = row[map.columns.report || 'report'] as Partial<ImportReport> | undefined;
    return {
      id: String(row[map.columns.id || 'id']),
      archiveName: String(row[map.columns.archiveName || 'archive_name'] ?? repJson?.archiveName ?? 'Archive'),
      importedAt: String(row[map.columns.importedAt || 'imported_at'] ?? repJson?.importedAt ?? new Date().toISOString()),
      filesDiscovered: Number(row[map.columns.filesDiscovered || 'files_discovered'] ?? repJson?.filesDiscovered ?? 0),
      filesProcessed: Number(row[map.columns.filesProcessed || 'files_processed'] ?? repJson?.filesProcessed ?? 0),
      unsupportedFiles: Number(repJson?.unsupportedFiles ?? 0),
      emptyFiles: Number(repJson?.emptyFiles ?? 0),
      validRecords: Number(row[map.columns.validRecords || 'valid_records'] ?? repJson?.validRecords ?? 0),
      importedRecords: Number(row[map.columns.importedRecords || 'imported_records'] ?? repJson?.importedRecords ?? 0),
      duplicateRecords: Number(row[map.columns.duplicateRecords || 'duplicate_records'] ?? repJson?.duplicateRecords ?? 0),
      invalidRecords: Number(row[map.columns.invalidRecords || 'invalid_records'] ?? repJson?.invalidRecords ?? 0),
      recordsByMetric: repJson?.recordsByMetric ?? {},
      recordsByDevice: repJson?.recordsByDevice ?? {},
      dateRange: {
        start: (row[map.columns.dateRangeStart || 'date_range_start'] as string | null) ?? repJson?.dateRange?.start ?? null,
        end: (row[map.columns.dateRangeEnd || 'date_range_end'] as string | null) ?? repJson?.dateRange?.end ?? null,
      },
      skippedReasons: repJson?.skippedReasons ?? [],
    };
  });
}

export async function getUserRecordCounts(userId: string, schema: DiscoveredSchema): Promise<Record<string, number>> {
  const admin = getSupabaseAdmin();
  if (!admin) return {};
  const counts: Record<string, number> = {};

  const targets: Array<[string, TableMapping | null]> = [
    ['health_records', schema.healthRecords],
    ['devices', schema.devices],
    ['import_batches', schema.importBatches],
    ['experiments', schema.experiments],
  ];

  for (const [label, map] of targets) {
    if (!map) continue;
    const userCol = getCol(map, 'userId', 'user_id')!;
    const { count } = await admin
      .from(map.tableName)
      .select('*', { count: 'exact', head: true })
      .eq(userCol, userId);
    counts[label] = count ?? 0;
  }

  return counts;
}

export async function listUserExperiments(userId: string): Promise<ExperimentRecord[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const schema = await discoverExistingSchema();
  if (!schema.experiments) return [];

  const map = schema.experiments;
  const { data, error } = await admin
    .from(map.tableName)
    .select('*')
    .eq(map.columns.userId || 'user_id', userId)
    .order(map.columns.createdAt || 'created_at', { ascending: false });

  if (error || !data) return [];

  return (data as Array<Record<string, unknown>>).map((row) => ({
    id: String(row[map.columns.id || 'id']),
    userId,
    name: String(row[map.columns.name || 'name'] ?? ''),
    description: String(row[map.columns.description || 'description'] ?? ''),
    target: String(row[map.columns.target || 'target'] ?? ''),
    durationDays: Number(row[map.columns.durationDays || 'duration_days'] ?? 7),
    startDate: String(row[map.columns.startDate || 'start_date'] ?? ''),
    endDate: String(row[map.columns.endDate || 'end_date'] ?? ''),
    metrics: Array.isArray(row[map.columns.metrics || 'metrics'])
      ? (row[map.columns.metrics || 'metrics'] as string[])
      : [],
    status: (String(row[map.columns.status || 'status'] ?? 'active') as ExperimentRecord['status']),
    baselineSummary: (row[map.columns.baselineSummary || 'baseline_summary'] as ExperimentRecord['baselineSummary']) ?? null,
    followupSummary: (row[map.columns.followupSummary || 'followup_summary'] as ExperimentRecord['followupSummary']) ?? null,
    aiExplanation: row[map.columns.aiExplanation || 'ai_explanation']
      ? String(row[map.columns.aiExplanation || 'ai_explanation'])
      : null,
    createdAt: String(row[map.columns.createdAt || 'created_at'] ?? new Date().toISOString()),
  }));
}

export async function computeExperimentPeriods(
  userId: string,
  startDate: string,
  endDate: string,
  durationDays: number,
  metrics: string[],
): Promise<{
  baselineSummary: Record<string, { avg: number; count: number; unit: string }>;
  followupSummary: Record<string, { avg: number; count: number; unit: string }>;
}> {
  const startMs = new Date(`${startDate}T00:00:00.000Z`).getTime();
  const baselineStartIso = new Date(startMs - durationDays * 86400_000).toISOString();
  const baselineEndIso = new Date(startMs - 1).toISOString();
  const followupStartIso = `${startDate}T00:00:00.000Z`;
  const followupEndIso = `${endDate}T23:59:59.999Z`;

  const [baselineRecords, followupRecords] = await Promise.all([
    queryHealthRecords(userId, { startDate: baselineStartIso, endDate: baselineEndIso, limit: 3000 }),
    queryHealthRecords(userId, { startDate: followupStartIso, endDate: followupEndIso, limit: 3000 }),
  ]);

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
