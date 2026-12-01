import { getSupabaseServiceRoleKey, getSupabaseUrl } from '../config.ts';
import type { SchemaInspectionResult } from '../../src/types/health.ts';

export interface TableMapping {
  tableName: string;
  columns: Record<string, string>;
  rawColumns: string[];
}

export interface DiscoveredSchema {
  tables: Array<{ name: string; columns: string[]; mappedRole: string | null }>;
  profiles: TableMapping | null;
  healthRecords: TableMapping | null;
  devices: TableMapping | null;
  importBatches: TableMapping | null;
  experiments: TableMapping | null;
  notifications: TableMapping | null;
  discoveredAt: number;
}

let cachedSchema: DiscoveredSchema | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;

function pickColumn(available: string[], candidates: string[]): string | null {
  const lowerMap = new Map(available.map((c) => [c.toLowerCase(), c]));
  for (const cand of candidates) {
    const found = lowerMap.get(cand.toLowerCase());
    if (found) return found;
  }
  return null;
}

function buildMapping(
  tableName: string,
  availableCols: string[],
  fieldCandidates: Record<string, string[]>,
): TableMapping {
  const columns: Record<string, string> = {};
  for (const [logicalKey, candidates] of Object.entries(fieldCandidates)) {
    const matched = pickColumn(availableCols, candidates);
    if (matched) columns[logicalKey] = matched;
  }
  return { tableName, columns, rawColumns: availableCols };
}

function findBestTable(
  tables: Array<{ name: string; columns: string[] }>,
  preferredNames: string[],
  requiredColHint?: string[],
): { name: string; columns: string[] } | null {
  for (const name of preferredNames) {
    const exact = tables.find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (exact) return exact;
  }
  if (requiredColHint && requiredColHint.length > 0) {
    for (const t of tables) {
      const lowerCols = t.columns.map((c) => c.toLowerCase());
      if (requiredColHint.every((hint) => lowerCols.includes(hint.toLowerCase()))) {
        return t;
      }
    }
  }
  return null;
}

export async function discoverExistingSchema(forceRefresh = false): Promise<DiscoveredSchema> {
  if (!forceRefresh && cachedSchema && Date.now() - cachedSchema.discoveredAt < CACHE_TTL_MS) {
    return cachedSchema;
  }

  const supabaseUrl = getSupabaseUrl();
  const serviceKey = getSupabaseServiceRoleKey();
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }

  const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/`, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Accept: 'application/openapi+json',
    },
  });

  if (!res.ok) {
    throw new Error(`Failed to introspect Supabase schema (HTTP ${res.status})`);
  }

  const spec = (await res.json()) as {
    definitions?: Record<string, { properties?: Record<string, unknown> }>;
  };

  const rawTables: Array<{ name: string; columns: string[] }> = [];
  const definitions = spec.definitions || {};
  for (const [tableName, def] of Object.entries(definitions)) {
    const cols = def.properties ? Object.keys(def.properties) : [];
    rawTables.push({ name: tableName, columns: cols });
  }

  const profilesTable = findBestTable(rawTables, ['profiles', 'user_profiles', 'users']);
  const healthTable = findBestTable(
    rawTables,
    ['health_records', 'health_metrics', 'health_data', 'measurements', 'vitals', 'biometrics', 'fit_records'],
    ['user_id', 'value'],
  );
  const devicesTable = findBestTable(rawTables, ['devices', 'user_devices', 'connected_devices', 'wearables']);
  const batchesTable = findBestTable(rawTables, ['import_batches', 'takeout_imports', 'import_reports', 'imports']);
  const experimentsTable = findBestTable(rawTables, ['experiments', 'lifestyle_experiments', 'personal_experiments']);
  const notificationsTable = findBestTable(rawTables, ['notifications', 'alerts', 'user_notifications']);

  const roleMap = new Map<string, string>();
  if (profilesTable) roleMap.set(profilesTable.name, 'profiles');
  if (healthTable) roleMap.set(healthTable.name, 'health_records');
  if (devicesTable) roleMap.set(devicesTable.name, 'devices');
  if (batchesTable) roleMap.set(batchesTable.name, 'import_batches');
  if (experimentsTable) roleMap.set(experimentsTable.name, 'experiments');
  if (notificationsTable) roleMap.set(notificationsTable.name, 'notifications');

  const discovered: DiscoveredSchema = {
    tables: rawTables.map((t) => ({
      name: t.name,
      columns: t.columns,
      mappedRole: roleMap.get(t.name) ?? null,
    })),
    profiles: profilesTable
      ? buildMapping(profilesTable.name, profilesTable.columns, {
          id: ['id', 'user_id'],
          userId: ['user_id', 'id'],
          email: ['email'],
          fullName: ['full_name', 'name', 'display_name', 'username'],
          age: ['age'],
          gender: ['gender', 'sex'],
          heightCm: ['height_cm', 'height'],
          weightKg: ['weight_kg', 'weight'],
          dailyStepGoal: ['daily_step_goal', 'step_goal', 'target_steps'],
          sleepGoalHours: ['sleep_goal_hours', 'sleep_goal', 'target_sleep'],
          timezone: ['timezone', 'time_zone'],
          onboardingCompleted: ['onboarding_completed', 'onboarded'],
          updatedAt: ['updated_at'],
        })
      : null,
    healthRecords: healthTable
      ? buildMapping(healthTable.name, healthTable.columns, {
          id: ['id'],
          userId: ['user_id'],
          metric: ['metric_type', 'metric', 'type', 'category', 'data_type'],
          metricLabel: ['metric_label', 'label'],
          value: ['value', 'numeric_value', 'val', 'reading'],
          unit: ['unit', 'units'],
          recordedAt: ['recorded_at', 'timestamp', 'measured_at', 'start_time', 'created_at'],
          endTime: ['end_time', 'ended_at'],
          source: ['source', 'data_source', 'origin_data_source_id', 'source_id'],
          deviceName: ['device_name', 'device', 'source_device'],
          dataTypeName: ['data_type_name', 'raw_type'],
          provenance: ['provenance', 'import_source', 'source_type', 'origin'],
          batchId: ['batch_id', 'import_batch_id'],
          recordHash: ['record_hash', 'dedupe_key', 'hash', 'fingerprint'],
          metadata: ['metadata', 'raw_metadata', 'extra'],
        })
      : null,
    devices: devicesTable
      ? buildMapping(devicesTable.name, devicesTable.columns, {
          id: ['id'],
          userId: ['user_id'],
          deviceName: ['device_name', 'name', 'model'],
          deviceType: ['device_type', 'type', 'category'],
          connectionMode: ['connection_mode', 'mode', 'sync_mode'],
          status: ['status', 'connection_status'],
          dataSource: ['data_source', 'source', 'source_identifier'],
          availableMetrics: ['available_metrics', 'metrics', 'supported_metrics'],
          lastSyncAt: ['last_sync_at', 'last_synced_at', 'updated_at'],
        })
      : null,
    importBatches: batchesTable
      ? buildMapping(batchesTable.name, batchesTable.columns, {
          id: ['id'],
          userId: ['user_id'],
          archiveName: ['archive_name', 'file_name', 'filename'],
          importedAt: ['imported_at', 'created_at'],
          filesDiscovered: ['files_discovered'],
          filesProcessed: ['files_processed'],
          validRecords: ['valid_records'],
          importedRecords: ['imported_records'],
          duplicateRecords: ['duplicate_records'],
          invalidRecords: ['invalid_records'],
          dateRangeStart: ['date_range_start', 'start_date'],
          dateRangeEnd: ['date_range_end', 'end_date'],
          report: ['report', 'report_json', 'metadata'],
        })
      : null,
    experiments: experimentsTable
      ? buildMapping(experimentsTable.name, experimentsTable.columns, {
          id: ['id'],
          userId: ['user_id'],
          name: ['name', 'title'],
          description: ['description', 'hypothesis'],
          target: ['target', 'goal', 'target_value'],
          durationDays: ['duration_days', 'duration'],
          startDate: ['start_date'],
          endDate: ['end_date'],
          metrics: ['metrics', 'relevant_metrics'],
          status: ['status'],
          baselineSummary: ['baseline_summary', 'baseline'],
          followupSummary: ['followup_summary', 'results_summary', 'results'],
          aiExplanation: ['ai_explanation', 'explanation', 'ai_analysis'],
          createdAt: ['created_at'],
        })
      : null,
    notifications: notificationsTable
      ? buildMapping(notificationsTable.name, notificationsTable.columns, {
          id: ['id'],
          userId: ['user_id'],
          title: ['title'],
          message: ['message', 'body', 'content'],
          category: ['category', 'type'],
          read: ['read', 'is_read'],
          createdAt: ['created_at'],
        })
      : null,
    discoveredAt: Date.now(),
  };

  cachedSchema = discovered;
  return discovered;
}

export function buildAdditiveSqlRecommendations(schema: DiscoveredSchema): string[] {
  const sql: string[] = [];

  if (!schema.profiles) {
    sql.push(
      `CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  age integer,
  gender text,
  height_cm numeric,
  weight_kg numeric,
  daily_step_goal integer DEFAULT 8000,
  sleep_goal_hours numeric DEFAULT 7.5,
  timezone text DEFAULT 'UTC',
  onboarding_completed boolean DEFAULT false,
  updated_at timestamptz DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own profile" ON public.profiles FOR ALL USING (auth.uid() = id);`,
    );
  }

  if (!schema.healthRecords) {
    sql.push(
      `CREATE TABLE IF NOT EXISTS public.health_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  metric_type text NOT NULL,
  metric_label text,
  value double precision NOT NULL,
  unit text NOT NULL,
  recorded_at timestamptz NOT NULL,
  end_time timestamptz,
  source text,
  device_name text,
  data_type_name text,
  provenance text NOT NULL DEFAULT 'google_takeout',
  batch_id uuid,
  record_hash text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, record_hash)
);
CREATE INDEX IF NOT EXISTS idx_health_records_user_time ON public.health_records(user_id, recorded_at DESC);
ALTER TABLE public.health_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own health records" ON public.health_records FOR ALL USING (auth.uid() = user_id);`,
    );
  }

  if (!schema.importBatches) {
    sql.push(
      `CREATE TABLE IF NOT EXISTS public.import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  archive_name text NOT NULL,
  files_discovered integer DEFAULT 0,
  files_processed integer DEFAULT 0,
  valid_records integer DEFAULT 0,
  imported_records integer DEFAULT 0,
  duplicate_records integer DEFAULT 0,
  invalid_records integer DEFAULT 0,
  date_range_start timestamptz,
  date_range_end timestamptz,
  report jsonb DEFAULT '{}'::jsonb,
  imported_at timestamptz DEFAULT now()
);
ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own import batches" ON public.import_batches FOR ALL USING (auth.uid() = user_id);`,
    );
  }

  if (!schema.experiments) {
    sql.push(
      `CREATE TABLE IF NOT EXISTS public.experiments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  target text,
  duration_days integer NOT NULL DEFAULT 7,
  start_date date NOT NULL,
  end_date date NOT NULL,
  metrics text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active',
  baseline_summary jsonb,
  followup_summary jsonb,
  ai_explanation text,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE public.experiments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own experiments" ON public.experiments FOR ALL USING (auth.uid() = user_id);`,
    );
  }

  if (!schema.devices) {
    sql.push(
      `CREATE TABLE IF NOT EXISTS public.devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_name text NOT NULL,
  device_type text NOT NULL,
  connection_mode text NOT NULL DEFAULT 'historical_import',
  status text NOT NULL DEFAULT 'connected',
  data_source text,
  available_metrics text[] DEFAULT '{}',
  last_sync_at timestamptz DEFAULT now()
);
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own devices" ON public.devices FOR ALL USING (auth.uid() = user_id);`,
    );
  }

  return sql;
}

export function formatInspectionSummary(
  schema: DiscoveredSchema,
  userRecordCounts: Record<string, number>,
): SchemaInspectionResult {
  return {
    connected: true,
    tablesDiscovered: schema.tables,
    mappings: {
      profiles: schema.profiles ? { tableName: schema.profiles.tableName, columns: schema.profiles.columns } : null,
      healthRecords: schema.healthRecords
        ? { tableName: schema.healthRecords.tableName, columns: schema.healthRecords.columns }
        : null,
      devices: schema.devices ? { tableName: schema.devices.tableName, columns: schema.devices.columns } : null,
      importBatches: schema.importBatches
        ? { tableName: schema.importBatches.tableName, columns: schema.importBatches.columns }
        : null,
      experiments: schema.experiments
        ? { tableName: schema.experiments.tableName, columns: schema.experiments.columns }
        : null,
      notifications: schema.notifications
        ? { tableName: schema.notifications.tableName, columns: schema.notifications.columns }
        : null,
    },
    userRecordCounts,
    recommendedAdditiveSql: buildAdditiveSqlRecommendations(schema),
  };
}
