import { getSupabaseBrowserClient } from './supabaseClient';
import type {
  ConfigStatus,
  DeviceConnectionInfo,
  ExperimentRecord,
  ImportReport,
  MetricSummaryCard,
  NormalizedHealthRecord,
  SchemaInspectionResult,
  UserProfile,
} from '../types/health';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly stage?: string;
  readonly errorCategory?: string;
  readonly retryable?: boolean;

  constructor(
    message: string,
    opts: { status: number; stage?: string; errorCategory?: string; retryable?: boolean },
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = opts.status;
    this.stage = opts.stage;
    this.errorCategory = opts.errorCategory;
    this.retryable = opts.retryable;
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const client = await getSupabaseBrowserClient();
  if (!client) return {};
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...authHeaders,
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let stage: string | undefined;
    let errorCategory: string | undefined;
    let retryable: boolean | undefined;
    try {
      const errBody = (await res.json()) as {
        error?: string;
        stage?: string;
        errorCategory?: string;
        retryable?: boolean;
      };
      if (errBody.error) message = errBody.error;
      stage = errBody.stage;
      errorCategory = errBody.errorCategory;
      retryable = errBody.retryable;
    } catch {
      // fallback to status
    }
    throw new ApiRequestError(message, {
      status: res.status,
      stage,
      errorCategory,
      retryable,
    });
  }
  return (await res.json()) as T;
}

export const api = {
  getConfigStatus: () => apiRequest<ConfigStatus>('/api/config/status'),
  inspectDatabase: (refresh = false) =>
    apiRequest<SchemaInspectionResult>(`/api/config/inspect-db${refresh ? '?refresh=1' : ''}`),

  getProfile: () => apiRequest<{ profile: UserProfile | null }>('/api/profile'),
  saveProfile: (payload: Partial<UserProfile>) =>
    apiRequest<{ profile: UserProfile }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getHealthSummary: (params?: { takeoutOnly?: boolean; startDate?: string; endDate?: string }) => {
    const q = new URLSearchParams();
    if (params?.takeoutOnly) q.set('takeoutOnly', 'true');
    if (params?.startDate) q.set('startDate', params.startDate);
    if (params?.endDate) q.set('endDate', params.endDate);
    const qs = q.toString();
    return apiRequest<{
      totalRecords: number;
      summaries: MetricSummaryCard[];
      devices: DeviceConnectionInfo[];
      dateRange: { start: string | null; end: string | null };
    }>(`/api/health/summary${qs ? `?${qs}` : ''}`);
  },

  getHealthHistory: (params?: {
    startDate?: string;
    endDate?: string;
    metric?: string;
    device?: string;
    batchId?: string;
    takeoutOnly?: boolean;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.startDate) q.set('startDate', params.startDate);
    if (params?.endDate) q.set('endDate', params.endDate);
    if (params?.metric) q.set('metric', params.metric);
    if (params?.device) q.set('device', params.device);
    if (params?.batchId) q.set('batchId', params.batchId);
    if (params?.takeoutOnly) q.set('takeoutOnly', 'true');
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return apiRequest<{ records: NormalizedHealthRecord[]; count: number }>(
      `/api/health/history${qs ? `?${qs}` : ''}`,
    );
  },

  downloadHealthDataExport: async (format: 'csv' | 'json', metric?: string) => {
    const authHeaders = await getAuthHeaders();
    const q = new URLSearchParams({ format });
    if (metric && metric !== 'all') q.set('metric', metric);
    const res = await fetch(`/api/health/export?${q.toString()}`, {
      headers: authHeaders,
    });
    if (!res.ok) {
      let msg = `Export failed with HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson.error) msg = errJson.error;
      } catch {
        // fallback
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `lifetwin-health-data-${dateStr}.${format}`;
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },

  getDevices: () => apiRequest<{ sources: DeviceConnectionInfo[] }>('/api/health/sources'),
  getNotifications: () =>
    apiRequest<{
      notifications: Array<{
        id: string;
        title: string;
        message: string;
        category?: string;
        created_at: string;
      }>;
    }>('/api/health/notifications'),

  sendEsp32Reading: (payload: { heart_rate?: number; spo2?: number; device_name?: string }) =>
    apiRequest<{
      recorded: number;
      timestamp: string;
      deviceName: string;
      records?: NormalizedHealthRecord[];
      storageMode?: string;
    }>('/api/health/sensors/esp32', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadTakeoutZip: (file: File) => {
    const form = new FormData();
    form.append('archive', file);
    return apiRequest<{ report: ImportReport; records: NormalizedHealthRecord[] }>(
      '/api/import/zip',
      {
        method: 'POST',
        body: form,
      },
    );
  },

  getImportHistory: () => apiRequest<{ history: ImportReport[] }>('/api/import/history'),

  aiChat: (payload: {
    message: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    pageContext?: string;
    localHealthContext?: {
      summaries: MetricSummaryCard[];
      recentRecords: NormalizedHealthRecord[];
      experiments: ExperimentRecord[];
    };
  }) =>
    apiRequest<{
      reply: string;
      navigationTarget: string | null;
      requiresConfirmation: boolean;
      supportingData: Array<{ label: string; value: string; period: string }>;
      modelUsed?: string;
    }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateTakeoutInsights: (filters?: {
    startDate?: string;
    endDate?: string;
    metric?: string;
    device?: string;
    batchId?: string;
    summaries?: MetricSummaryCard[];
    dateRange?: { start: string | null; end: string | null };
    devices?: string[];
    totalRecords?: number;
  }) =>
    apiRequest<{
      insights: Array<{
        title: string;
        category: string;
        observation: string;
        evidence: string;
        type: 'measured' | 'calculated' | 'interpretation';
      }>;
      note?: string;
    }>('/api/ai/insights', {
      method: 'POST',
      body: JSON.stringify(filters || {}),
    }),

  comparePeriods: (payload: {
    periodAStart: string;
    periodAEnd: string;
    periodBStart: string;
    periodBEnd: string;
  }) =>
    apiRequest<{
      periodA: { count: number; summaries: MetricSummaryCard[] };
      periodB: { count: number; summaries: MetricSummaryCard[] };
    }>('/api/ai/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listExperiments: () => apiRequest<{ experiments: ExperimentRecord[] }>('/api/experiments'),
  createExperiment: (payload: {
    name: string;
    description: string;
    target: string;
    durationDays: number;
    startDate: string;
    endDate: string;
    metrics: string[];
  }) =>
    apiRequest<{ experiment: ExperimentRecord }>('/api/experiments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateExperiment: (id: string, payload: { status?: string }) =>
    apiRequest<{ experiment: ExperimentRecord }>(`/api/experiments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  analyzeExperiment: (id: string) =>
    apiRequest<{ experiment: ExperimentRecord }>(`/api/experiments/${id}/analyze`, {
      method: 'POST',
    }),
  analyzeExperimentPayload: (experiment: ExperimentRecord) =>
    apiRequest<{ experiment: ExperimentRecord }>('/api/experiments/analyze', {
      method: 'POST',
      body: JSON.stringify({ experiment }),
    }),

  getVoices: () =>
    apiRequest<{
      voices: Array<{ voice_id: string; name: string; category?: string; preview_url?: string }>;
      fallback?: boolean;
      voiceListStatus?: 'ok' | 'missing_permissions' | 'auth_error' | 'unavailable';
      warning?: string;
    }>('/api/voice/voices'),

  speechToText: (audioBlob: Blob) => {
    const form = new FormData();
    form.append('audio', audioBlob, 'voice-input.webm');
    return apiRequest<{ text: string; languageCode?: string }>('/api/voice/stt', {
      method: 'POST',
      body: form,
    });
  },

  textToSpeechBlob: async (text: string, voiceId?: string): Promise<Blob> => {
    const authHeaders = await getAuthHeaders();
    const res = await fetch('/api/voice/tts', {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text, voiceId }),
    });
    if (!res.ok) {
      let msg = `TTS failed (${res.status})`;
      let stage = 'elevenlabs_tts';
      let errorCategory: string | undefined;
      let retryable: boolean | undefined;
      try {
        const b = (await res.json()) as {
          error?: string;
          stage?: string;
          errorCategory?: string;
          retryable?: boolean;
        };
        if (b.error) msg = b.error;
        if (b.stage) stage = b.stage;
        errorCategory = b.errorCategory;
        retryable = b.retryable;
      } catch {
        // ignore
      }
      throw new ApiRequestError(msg, {
        status: res.status,
        stage,
        errorCategory,
        retryable,
      });
    }
    return await res.blob();
  },
};
