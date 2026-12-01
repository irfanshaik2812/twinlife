import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  buildMetricSummaries,
  getUserDevices,
  listUserExperiments,
  queryHealthRecords,
} from '../services/healthDataService.ts';
import {
  chatWithHealthContext,
  GeminiApiError,
  generateTakeoutInsights,
} from '../integrations/gemini.ts';
import {
  buildMetricSummariesFromRecords,
  isZipImportedProvenance,
} from '../../src/utils/healthMetrics.ts';
import type {
  ExperimentRecord,
  MetricSummaryCard,
  NormalizedHealthRecord,
} from '../../src/types/health.ts';

const router = Router();

function handleGeminiRouteError(
  res: import('express').Response,
  err: unknown,
  stage: string,
  fallbackMessage: string,
) {
  if (err instanceof GeminiApiError) {
    res.status(err.statusCode).json({
      error: err.message,
      stage,
      provider: 'gemini',
      model: err.model,
      attempts: err.attempts,
      errorCategory: err.errorCategory,
      retryable: err.retryable,
    });
    return;
  }
  const msg = err instanceof Error ? err.message : fallbackMessage;
  const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
  res.status(status).json({
    error: msg,
    stage,
    provider: 'gemini',
    errorCategory: status === 503 ? 'config_error' : 'internal_error',
    retryable: status >= 500,
  });
}

function sanitizeClientRecords(raw: unknown): NormalizedHealthRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: NormalizedHealthRecord[] = [];
  for (const item of raw.slice(0, 3000)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const val = Number(r.value);
    const recordedAt = typeof r.recordedAt === 'string' ? r.recordedAt : '';
    const metric = typeof r.metric === 'string' ? r.metric : '';
    if (!metric || !recordedAt || !Number.isFinite(val)) continue;
    valid.push({
      id: typeof r.id === 'string' ? r.id : `local-${valid.length}`,
      userId: typeof r.userId === 'string' ? r.userId : '',
      metric,
      metricLabel: typeof r.metricLabel === 'string' ? r.metricLabel : metric,
      value: val,
      unit: typeof r.unit === 'string' ? r.unit : '',
      recordedAt,
      endTime: typeof r.endTime === 'string' ? r.endTime : null,
      source: typeof r.source === 'string' ? r.source : 'Imported ZIP',
      deviceName: typeof r.deviceName === 'string' ? r.deviceName : 'Smartwatch',
      provenance: (typeof r.provenance === 'string'
        ? r.provenance
        : 'smartwatch_zip') as NormalizedHealthRecord['provenance'],
      batchId: typeof r.batchId === 'string' ? r.batchId : null,
      recordHash: typeof r.recordHash === 'string' ? r.recordHash : undefined,
    });
  }
  return valid;
}

function sanitizeClientSummaries(raw: unknown): MetricSummaryCard[] {
  if (!Array.isArray(raw)) return [];
  const valid: MetricSummaryCard[] = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    if (typeof s.metric !== 'string' || !Number.isFinite(Number(s.latestValue))) continue;
    valid.push({
      metric: s.metric,
      label: typeof s.label === 'string' ? s.label : s.metric,
      latestValue: Number(s.latestValue),
      unit: typeof s.unit === 'string' ? s.unit : '',
      recordedAt: typeof s.recordedAt === 'string' ? s.recordedAt : '',
      source: typeof s.source === 'string' ? s.source : 'Imported ZIP',
      deviceName: typeof s.deviceName === 'string' ? s.deviceName : 'Smartwatch',
      recordCount: Number(s.recordCount) || 0,
      min: Number(s.min) || 0,
      max: Number(s.max) || 0,
      average: Number(s.average) || 0,
      dailyAverage: Number.isFinite(Number(s.dailyAverage)) ? Number(s.dailyAverage) : undefined,
      previousPeriodAvg:
        s.previousPeriodAvg !== null && s.previousPeriodAvg !== undefined
          ? Number(s.previousPeriodAvg)
          : null,
      changePercent:
        s.changePercent !== null && s.changePercent !== undefined ? Number(s.changePercent) : null,
      provenance: typeof s.provenance === 'string' ? s.provenance : 'smartwatch_zip',
    });
  }
  return valid;
}

router.post('/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as {
      message?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      pageContext?: string;
      localHealthContext?: {
        summaries?: unknown;
        recentRecords?: unknown;
        experiments?: unknown;
      };
    };

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    const clientRecords = sanitizeClientRecords(body.localHealthContext?.recentRecords);
    const clientSummaries = sanitizeClientSummaries(body.localHealthContext?.summaries);
    const clientExperiments = Array.isArray(body.localHealthContext?.experiments)
      ? (body.localHealthContext!.experiments as ExperimentRecord[])
      : [];

    // Safely query optional Supabase data without requiring health_records table to exist
    const [dbRecords, dbExperiments] = await Promise.all([
      queryHealthRecords(req.user!.id, { limit: 1500 }).catch(() => []),
      listUserExperiments(req.user!.id).catch(() => []),
    ]);

    const mergedRecords = [...clientRecords, ...dbRecords];
    const summaries =
      clientSummaries.length > 0
        ? clientSummaries
        : buildMetricSummariesFromRecords(mergedRecords);
    const experiments = clientExperiments.length > 0 ? clientExperiments : dbExperiments;

    const result = await chatWithHealthContext({
      message: message.slice(0, 2000),
      history: Array.isArray(body.history) ? body.history : [],
      pageContext: body.pageContext,
      summaries,
      recentRecords: mergedRecords,
      experiments,
    });

    res.json(result);
  } catch (err) {
    handleGeminiRouteError(res, err, 'gemini_chat', 'AI assistant request failed.');
  }
});

router.post('/insights', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as {
      startDate?: string;
      endDate?: string;
      metric?: string;
      device?: string;
      batchId?: string;
      summaries?: unknown;
      dateRange?: { start?: string | null; end?: string | null };
      devices?: unknown;
      totalRecords?: unknown;
      records?: unknown;
    };

    // 1. Prefer validated imported ZIP summaries/records passed from client local state
    const clientSummaries = sanitizeClientSummaries(body.summaries);
    const clientRecords = sanitizeClientRecords(body.records);

    let summaries: MetricSummaryCard[] = clientSummaries;
    let totalRecords = Number(body.totalRecords) || clientRecords.length;
    let devices: string[] = Array.isArray(body.devices) ? body.devices.map(String) : [];
    let dateRange: { start: string | null; end: string | null } = {
      start: body.dateRange?.start ?? null,
      end: body.dateRange?.end ?? null,
    };

    if (summaries.length === 0 && clientRecords.length > 0) {
      const zipRecords = clientRecords.filter((r) => isZipImportedProvenance(r.provenance));
      summaries = buildMetricSummariesFromRecords(zipRecords);
      totalRecords = zipRecords.length;
      devices = Array.from(new Set(zipRecords.map((r) => r.deviceName)));
      const timestamps = zipRecords.map((r) => r.recordedAt).sort();
      dateRange = {
        start: timestamps[0] || null,
        end: timestamps[timestamps.length - 1] || null,
      };
    }

    // 2. Fallback to optional Supabase records if client did not provide any
    if (summaries.length === 0) {
      const dbRecords = await queryHealthRecords(req.user!.id, {
        startDate: body.startDate,
        endDate: body.endDate,
        metric: body.metric,
        device: body.device,
        batchId: body.batchId,
        takeoutOnly: true,
        limit: 3000,
      }).catch(() => []);

      if (dbRecords.length > 0) {
        summaries = buildMetricSummaries(dbRecords);
        totalRecords = dbRecords.length;
        devices = Array.from(new Set(dbRecords.map((r) => r.deviceName)));
        const timestamps = dbRecords.map((r) => r.recordedAt).sort();
        dateRange = {
          start: timestamps[0] || null,
          end: timestamps[timestamps.length - 1] || null,
        };
      }
    }

    if (summaries.length === 0 || totalRecords === 0) {
      res.json({
        insights: [],
        note: 'No imported ZIP health records match the current filters.',
      });
      return;
    }

    const insights = await generateTakeoutInsights({
      summaries,
      dateRange,
      devices,
      totalRecords,
    });

    res.json({ insights });
  } catch (err) {
    handleGeminiRouteError(res, err, 'gemini_insights', 'Failed to generate AI insights.');
  }
});

router.post('/compare', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as {
      periodAStart?: string;
      periodAEnd?: string;
      periodBStart?: string;
      periodBEnd?: string;
    };

    if (!body.periodAStart || !body.periodAEnd || !body.periodBStart || !body.periodBEnd) {
      res.status(400).json({ error: 'All four period dates are required for comparison.' });
      return;
    }

    const [recordsA, recordsB, devices] = await Promise.all([
      queryHealthRecords(req.user!.id, {
        startDate: body.periodAStart,
        endDate: body.periodAEnd,
        limit: 2000,
      }).catch(() => []),
      queryHealthRecords(req.user!.id, {
        startDate: body.periodBStart,
        endDate: body.periodBEnd,
        limit: 2000,
      }).catch(() => []),
      getUserDevices(req.user!.id).catch(() => []),
    ]);

    res.json({
      periodA: {
        count: recordsA.length,
        summaries: buildMetricSummaries(recordsA),
      },
      periodB: {
        count: recordsB.length,
        summaries: buildMetricSummaries(recordsB),
      },
      devices,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to compare periods.',
    });
  }
});

export default router;
