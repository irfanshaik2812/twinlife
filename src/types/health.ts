export type MetricCategory =
  | 'heart_rate'
  | 'spo2'
  | 'steps'
  | 'distance'
  | 'calories'
  | 'sleep'
  | 'active_minutes'
  | 'heart_points'
  | 'weight'
  | 'height'
  | 'speed'
  | string;

export interface NormalizedHealthRecord {
  id: string;
  userId: string;
  metric: MetricCategory;
  metricLabel: string;
  value: number;
  unit: string;
  recordedAt: string;
  endTime?: string | null;
  source: string;
  deviceName: string;
  dataTypeName?: string;
  provenance: 'google_takeout' | 'fastrack_zip' | 'smartwatch_zip' | 'smartwatch_sync' | 'esp32_sensor' | 'unknown';
  batchId?: string | null;
  recordHash?: string;
}

export interface MetricSummaryCard {
  metric: MetricCategory;
  label: string;
  latestValue: number;
  unit: string;
  recordedAt: string;
  source: string;
  deviceName: string;
  recordCount: number;
  min: number;
  max: number;
  average: number;
  dailyAverage?: number;
  previousPeriodAvg?: number | null;
  changePercent?: number | null;
  provenance: string;
}

export interface DeviceConnectionInfo {
  id: string;
  deviceName: string;
  deviceType: 'smartwatch' | 'esp32' | 'takeout' | 'companion';
  connectionMode: 'live' | 'periodic_sync' | 'historical_import' | 'disconnected';
  status: string;
  dataSource: string;
  availableMetrics: string[];
  lastSyncAt: string | null;
  recordCount: number;
}

export interface ImportReport {
  id?: string;
  archiveName: string;
  importedAt: string;
  detectedFormat?: 'google_takeout' | 'fastrack_smart_world' | 'smartwatch_csv' | 'smartwatch_json' | 'mixed_health_archive' | string;
  archiveSource?: string;
  deviceModel?: string;
  filesDiscovered: number;
  filesProcessed: number;
  unsupportedFiles: number;
  emptyFiles: number;
  validRecords: number;
  importedRecords: number;
  duplicateRecords: number;
  invalidRecords: number;
  recordsByMetric: Record<string, number>;
  recordsByDevice: Record<string, number>;
  dateRange: {
    start: string | null;
    end: string | null;
  };
  skippedReasons: Array<{ file: string; reason: string }>;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  age?: number | null;
  gender?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  dailyStepGoal?: number | null;
  sleepGoalHours?: number | null;
  timezone?: string | null;
  onboardingCompleted?: boolean;
}

export interface ExperimentRecord {
  id: string;
  userId: string;
  name: string;
  description: string;
  target: string;
  durationDays: number;
  startDate: string;
  endDate: string;
  metrics: string[];
  status: 'planned' | 'active' | 'completed' | 'paused';
  baselineSummary?: Record<string, { avg: number; count: number; unit: string }> | null;
  followupSummary?: Record<string, { avg: number; count: number; unit: string }> | null;
  aiExplanation?: string | null;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  pageContext?: string;
  navigationTarget?: string | null;
  supportingData?: Array<{ label: string; value: string; period: string }>;
}

export interface PublicConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export interface ConfigStatus {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  geminiConfigured: boolean;
  elevenlabsConfigured: boolean;
  missingVars: string[];
}

export interface SchemaInspectionResult {
  connected: boolean;
  tablesDiscovered: Array<{
    name: string;
    columns: string[];
    mappedRole: string | null;
  }>;
  mappings: Record<string, { tableName: string; columns: Record<string, string> } | null>;
  userRecordCounts: Record<string, number>;
  recommendedAdditiveSql: string[];
  error?: string;
}
