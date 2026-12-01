import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { getGeminiApiKey } from '../config.ts';
import type {
  ExperimentRecord,
  MetricSummaryCard,
  NormalizedHealthRecord,
} from '../../src/types/health.ts';

export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

export type GeminiErrorCategory =
  | 'config_error'
  | 'service_unavailable'
  | 'rate_limited'
  | 'auth_error'
  | 'bad_request'
  | 'network_timeout'
  | 'internal_error';

export class GeminiApiError extends Error {
  readonly statusCode: number;
  readonly errorCategory: GeminiErrorCategory;
  readonly retryable: boolean;
  readonly model: string;
  readonly attempts: number;

  constructor(
    message: string,
    opts: {
      statusCode: number;
      errorCategory: GeminiErrorCategory;
      retryable: boolean;
      model: string;
      attempts: number;
    },
  ) {
    super(message);
    this.name = 'GeminiApiError';
    this.statusCode = opts.statusCode;
    this.errorCategory = opts.errorCategory;
    this.retryable = opts.retryable;
    this.model = opts.model;
    this.attempts = opts.attempts;
  }
}

export interface ClassifiedGeminiError {
  statusCode: number;
  errorCategory: GeminiErrorCategory;
  retryable: boolean;
  userMessage: string;
}

export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  const errObj = err as {
    status?: number;
    statusCode?: number;
    code?: number | string;
    name?: string;
    message?: string;
  };
  const rawMsg =
    err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown Gemini error';
  const lower = rawMsg.toLowerCase();

  if (lower.includes('gemini_api_key')) {
    return {
      statusCode: 503,
      errorCategory: 'config_error',
      retryable: false,
      userMessage: 'GEMINI_API_KEY is not configured in backend environment secrets.',
    };
  }

  let numericStatus =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.statusCode === 'number'
        ? errObj.statusCode
        : typeof errObj?.code === 'number'
          ? errObj.code
          : 0;

  if (!numericStatus) {
    const codeMatch = rawMsg.match(/"code"\s*:\s*(\d{3})|\bHTTP\s*(\d{3})\b|\b(400|401|403|404|429|500|502|503|504)\b/);
    const extracted = codeMatch?.[1] || codeMatch?.[2] || codeMatch?.[3];
    if (extracted) numericStatus = Number(extracted);
  }

  if (
    errObj?.name === 'AbortError' ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('etimedout') ||
    lower.includes('econnreset')
  ) {
    return {
      statusCode: 504,
      errorCategory: 'network_timeout',
      retryable: true,
      userMessage:
        'Gemini AI request timed out while waiting for a response. Please try again in a moment.',
    };
  }

  if (
    numericStatus === 503 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily')
  ) {
    return {
      statusCode: 503,
      errorCategory: 'service_unavailable',
      retryable: true,
      userMessage:
        'Gemini AI is temporarily experiencing high demand (HTTP 503). Please retry shortly.',
    };
  }

  if (numericStatus === 429 || lower.includes('resource_exhausted') || lower.includes('rate limit') || lower.includes('quota')) {
    return {
      statusCode: 429,
      errorCategory: 'rate_limited',
      retryable: true,
      userMessage: 'Gemini AI rate limit reached temporarily (HTTP 429). Please try again shortly.',
    };
  }

  if (numericStatus === 502 || numericStatus === 504) {
    return {
      statusCode: numericStatus,
      errorCategory: 'service_unavailable',
      retryable: true,
      userMessage: `Gemini AI upstream gateway error (HTTP ${numericStatus}). Please try again.`,
    };
  }

  if (
    numericStatus === 401 ||
    numericStatus === 403 ||
    lower.includes('unauthenticated') ||
    lower.includes('permission_denied') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key')
  ) {
    return {
      statusCode: numericStatus || 403,
      errorCategory: 'auth_error',
      retryable: false,
      userMessage: 'Gemini API authentication failed. Verify GEMINI_API_KEY configuration.',
    };
  }

  if (numericStatus === 400 || numericStatus === 404 || lower.includes('invalid_argument')) {
    return {
      statusCode: numericStatus || 400,
      errorCategory: 'bad_request',
      retryable: false,
      userMessage: 'Gemini rejected the request payload. Verify model or input formatting.',
    };
  }

  return {
    statusCode: numericStatus >= 400 ? numericStatus : 500,
    errorCategory: 'internal_error',
    retryable: numericStatus >= 500 || lower.includes('fetch failed'),
    userMessage: 'Gemini AI request failed unexpectedly. Please try again.',
  };
}

function logGeminiDiagnostic(info: {
  stage: string;
  model: string;
  httpStatus: number;
  durationMs: number;
  attempt: number;
  errorCategory?: string;
  outcome: 'ok' | 'retrying' | 'failed';
}): void {
  // Structured diagnostic log containing NO secrets, tokens, or personal health data
  if (info.outcome === 'failed') {
    console.warn(
      `[LifeTwin Diagnostic] stage=${info.stage} provider=gemini model=${info.model} httpStatus=${info.httpStatus} durationMs=${info.durationMs} attempt=${info.attempt} errorCategory=${info.errorCategory || 'internal_error'}`,
    );
    return;
  }
  console.info(
    `[LifeTwin] stage=${info.stage} provider=gemini model=${info.model} httpStatus=${info.httpStatus} durationMs=${info.durationMs} attempt=${info.attempt} outcome=${info.outcome}`,
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RetryOptions {
  stage: string;
  primaryModel?: string;
  fallbackModel?: string | null;
  maxRetries?: number;
  fallbackMaxRetries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

export async function executeGeminiWithRetry<T>(
  invokeModel: (model: string, abortSignal: AbortSignal) => Promise<T>,
  opts: RetryOptions,
): Promise<{ result: T; modelUsed: string; attempts: number }> {
  const primaryModel = opts.primaryModel || PRIMARY_GEMINI_MODEL;
  const fallbackModel =
    opts.fallbackModel === undefined ? FALLBACK_GEMINI_MODEL : opts.fallbackModel;
  const maxRetries = opts.maxRetries ?? 2;
  const fallbackMaxRetries = opts.fallbackMaxRetries ?? 1;
  const baseDelayMs = opts.baseDelayMs ?? 400;
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const delayFn = opts.sleepFn || sleep;

  let totalAttempts = 0;
  let lastClassified: ClassifiedGeminiError | null = null;
  let lastModel = primaryModel;

  // Try primary model with exponential backoff on retryable errors (503/429/timeout)
  for (let retryIdx = 0; retryIdx <= maxRetries; retryIdx++) {
    totalAttempts++;
    lastModel = primaryModel;
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const result = await Promise.race([
        invokeModel(primaryModel, controller.signal),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener(
            'abort',
            () => {
              const abortErr = new Error('Gemini request timed out');
              abortErr.name = 'AbortError';
              reject(abortErr);
            },
            { once: true },
          );
        }),
      ]);
      clearTimeout(timer);
      logGeminiDiagnostic({
        stage: opts.stage,
        model: primaryModel,
        httpStatus: 200,
        durationMs: Date.now() - startedAt,
        attempt: totalAttempts,
        outcome: 'ok',
      });
      return { result, modelUsed: primaryModel, attempts: totalAttempts };
    } catch (err) {
      clearTimeout(timer);
      const classified = classifyGeminiError(err);
      lastClassified = classified;

      const hasMorePrimaryOrFallback =
        classified.retryable &&
        (retryIdx < maxRetries ||
          Boolean(
            fallbackModel &&
              fallbackModel !== primaryModel &&
              (classified.errorCategory === 'service_unavailable' ||
                classified.errorCategory === 'rate_limited' ||
                classified.errorCategory === 'network_timeout'),
          ));

      logGeminiDiagnostic({
        stage: opts.stage,
        model: primaryModel,
        httpStatus: classified.statusCode,
        durationMs: Date.now() - startedAt,
        attempt: totalAttempts,
        errorCategory: classified.errorCategory,
        outcome: hasMorePrimaryOrFallback ? 'retrying' : 'failed',
      });

      if (!classified.retryable) {
        throw new GeminiApiError(classified.userMessage, {
          statusCode: classified.statusCode,
          errorCategory: classified.errorCategory,
          retryable: false,
          model: primaryModel,
          attempts: totalAttempts,
        });
      }

      if (retryIdx < maxRetries) {
        const jitter = Math.floor(Math.random() * 150);
        const waitMs = baseDelayMs * Math.pow(2, retryIdx) + jitter;
        await delayFn(waitMs);
      }
    }
  }

  // Optional fallback model ONLY if primary remained temporarily unavailable (503 / 429 / timeout)
  if (
    fallbackModel &&
    fallbackModel !== primaryModel &&
    lastClassified &&
    (lastClassified.errorCategory === 'service_unavailable' ||
      lastClassified.errorCategory === 'rate_limited' ||
      lastClassified.errorCategory === 'network_timeout')
  ) {
    for (let fbIdx = 0; fbIdx <= fallbackMaxRetries; fbIdx++) {
      totalAttempts++;
      lastModel = fallbackModel;
      const startedAt = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const result = await Promise.race([
          invokeModel(fallbackModel, controller.signal),
          new Promise<never>((_, reject) => {
            controller.signal.addEventListener(
              'abort',
              () => {
                const abortErr = new Error('Gemini fallback request timed out');
                abortErr.name = 'AbortError';
                reject(abortErr);
              },
              { once: true },
            );
          }),
        ]);
        clearTimeout(timer);
        logGeminiDiagnostic({
          stage: opts.stage,
          model: fallbackModel,
          httpStatus: 200,
          durationMs: Date.now() - startedAt,
          attempt: totalAttempts,
          outcome: 'ok',
        });
        return { result, modelUsed: fallbackModel, attempts: totalAttempts };
      } catch (err) {
        clearTimeout(timer);
        const classified = classifyGeminiError(err);
        lastClassified = classified;
        const willRetryFallback = classified.retryable && fbIdx < fallbackMaxRetries;
        logGeminiDiagnostic({
          stage: opts.stage,
          model: fallbackModel,
          httpStatus: classified.statusCode,
          durationMs: Date.now() - startedAt,
          attempt: totalAttempts,
          errorCategory: classified.errorCategory,
          outcome: willRetryFallback ? 'retrying' : 'failed',
        });
        if (!willRetryFallback) break;
        await delayFn(baseDelayMs + Math.floor(Math.random() * 150));
      }
    }
  }

  throw new GeminiApiError(
    lastClassified?.userMessage ||
      'Gemini AI is temporarily unavailable (HTTP 503). Please try again shortly.',
    {
      statusCode: lastClassified?.statusCode || 503,
      errorCategory: lastClassified?.errorCategory || 'service_unavailable',
      retryable: lastClassified?.retryable ?? true,
      model: lastModel,
      attempts: totalAttempts,
    },
  );
}

function getAiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new GeminiApiError('GEMINI_API_KEY is not configured in environment secrets.', {
      statusCode: 503,
      errorCategory: 'config_error',
      retryable: false,
      model: PRIMARY_GEMINI_MODEL,
      attempts: 0,
    });
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ChatAssistantResponse {
  reply: string;
  navigationTarget: string | null;
  requiresConfirmation: boolean;
  supportingData: Array<{ label: string; value: string; period: string }>;
  modelUsed?: string;
}

const VALID_ROUTES = [
  '/dashboard',
  '/assistant',
  '/digital-twin',
  '/time-travel',
  '/experiments',
  '/insights',
  '/devices',
  '/profile',
  '/settings',
  '/notifications',
];

export async function chatWithHealthContext(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  pageContext?: string;
  summaries: MetricSummaryCard[];
  recentRecords: NormalizedHealthRecord[];
  experiments: ExperimentRecord[];
}): Promise<ChatAssistantResponse> {
  const ai = getAiClient();

  const compactSummaries = params.summaries.map((s) => ({
    metric: s.label,
    latest: `${s.latestValue} ${s.unit}`,
    recordedAt: s.recordedAt,
    min: s.min,
    max: s.max,
    avg: s.average,
    dailyAverage: s.dailyAverage,
    count: s.recordCount,
    device: s.deviceName,
    provenance: s.provenance,
    change7dPct: s.changePercent,
  }));

  const dailyBuckets = new Map<
    string,
    { sum: number; count: number; min: number; max: number; unit: string; metric: string }
  >();
  for (const r of params.recentRecords.slice(0, 1500)) {
    const day = r.recordedAt.slice(0, 10);
    const key = `${day}|${r.metricLabel}`;
    const existing = dailyBuckets.get(key);
    if (existing) {
      existing.sum += r.value;
      existing.count += 1;
      existing.min = Math.min(existing.min, r.value);
      existing.max = Math.max(existing.max, r.value);
    } else {
      dailyBuckets.set(key, {
        sum: r.value,
        count: 1,
        min: r.value,
        max: r.value,
        unit: r.unit,
        metric: r.metricLabel,
      });
    }
  }

  const dailySummaryRows = Array.from(dailyBuckets.entries())
    .map(([key, b]) => {
      const [day] = key.split('|');
      return {
        date: day,
        metric: b.metric,
        avg: Number((b.sum / b.count).toFixed(2)),
        total: Number(b.sum.toFixed(2)),
        min: Number(b.min.toFixed(2)),
        max: Number(b.max.toFixed(2)),
        samples: b.count,
        unit: b.unit,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 45);

  const systemInstruction = `You are LifeTwin AI, a personal health intelligence assistant.
STRICT GROUNDING RULES:
1. Never invent, estimate, or fabricate personal health readings. Use ONLY the verified records provided in the JSON context below.
2. If a requested metric or date range has no records, clearly state what is missing.
3. Explicitly distinguish between actual measured records, calculated averages/summaries, and AI interpretations.
4. Include time periods and supporting figures for key findings.
5. Do NOT provide medical diagnoses or emergency medical advice; frame recommendations as general wellness observations.
6. Navigation commands: If the user explicitly asks to open or navigate to a section (e.g., Digital Twin, AI Insights, Time Travel, Experiment Lab, Dashboard, Devices, Profile, Settings, Notifications), set navigationTarget to one of: ${VALID_ROUTES.join(', ')}. Otherwise set navigationTarget to null.
7. Current user page: ${params.pageContext || 'Dashboard'}.

VERIFIED USER METRIC SUMMARIES:
${JSON.stringify(compactSummaries)}

VERIFIED DAILY AGGREGATES (MOST RECENT):
${JSON.stringify(dailySummaryRows)}

ACTIVE/PAST EXPERIMENTS:
${JSON.stringify(params.experiments.slice(0, 10))}`;

  const conversationText = params.history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n');

  const prompt = `${conversationText ? `Previous conversation:\n${conversationText}\n\n` : ''}User question: ${params.message}`;

  const { result: response, modelUsed } = await executeGeminiWithRetry(
    (model, abortSignal) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          abortSignal,
          ...(model === PRIMARY_GEMINI_MODEL
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description:
                  'Clear, helpful, grounded response referencing actual dates, units, and sources.',
              },
              navigationTarget: {
                type: Type.STRING,
                description: 'Valid app route if user asked to navigate, or empty string if none.',
              },
              requiresConfirmation: {
                type: Type.BOOLEAN,
                description: 'True only if user requested a destructive or sensitive action.',
              },
              supportingData: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    value: { type: Type.STRING },
                    period: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      }),
    { stage: 'gemini_chat' },
  );

  const raw = (response.text || '{}').trim();
  let parsed: {
    reply?: string;
    navigationTarget?: string;
    requiresConfirmation?: boolean;
    supportingData?: Array<{ label: string; value: string; period: string }>;
  } = {};
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = { reply: raw || 'I could not parse the AI response.' };
  }

  const nav =
    parsed.navigationTarget && VALID_ROUTES.includes(parsed.navigationTarget)
      ? parsed.navigationTarget
      : null;

  return {
    reply: parsed.reply || 'I could not generate an analysis from the available records.',
    navigationTarget: nav,
    requiresConfirmation: Boolean(parsed.requiresConfirmation),
    supportingData: Array.isArray(parsed.supportingData) ? parsed.supportingData.slice(0, 6) : [],
    modelUsed,
  };
}

export async function generateTakeoutInsights(params: {
  summaries: MetricSummaryCard[];
  dateRange: { start: string | null; end: string | null };
  devices: string[];
  totalRecords: number;
}): Promise<
  Array<{
    title: string;
    category: string;
    observation: string;
    evidence: string;
    type: 'measured' | 'calculated' | 'interpretation';
  }>
> {
  if (params.totalRecords === 0 || params.summaries.length === 0) {
    return [];
  }

  const ai = getAiClient();
  const prompt = `Analyze these genuine imported smartwatch/health archive metrics and produce 4 to 6 grounded, traceable insights.
Date range: ${params.dateRange.start || 'unknown'} to ${params.dateRange.end || 'unknown'}
Devices detected: ${params.devices.join(', ') || 'Unknown'}
Total imported records: ${params.totalRecords}
Metric summaries: ${JSON.stringify(params.summaries)}

Rules:
- Every insight MUST cite specific numbers, units, and counts from the provided summaries.
- Note any missing categories or measurement gaps honestly (e.g. if sleep, calories, or SpO2 is absent or sparse).
- Distinguish clearly between measured data, calculated summaries, and wellness interpretations.
- Do not fabricate measurements or diagnose diseases.`;

  const { result: response } = await executeGeminiWithRetry(
    (model, abortSignal) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          abortSignal,
          ...(model === PRIMARY_GEMINI_MODEL
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                category: { type: Type.STRING },
                observation: { type: Type.STRING },
                evidence: { type: Type.STRING },
                type: { type: Type.STRING },
              },
            },
          },
        },
      }),
    { stage: 'gemini_insights' },
  );

  try {
    const parsed = JSON.parse((response.text || '[]').trim()) as Array<{
      title: string;
      category: string;
      observation: string;
      evidence: string;
      type: 'measured' | 'calculated' | 'interpretation';
    }>;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function analyzeExperimentWithGemini(experiment: ExperimentRecord): Promise<string> {
  const ai = getAiClient();
  const prompt = `Analyze this personal lifestyle experiment using ONLY the genuine baseline and follow-up summaries provided.
Experiment: ${experiment.name}
Description: ${experiment.description}
Target: ${experiment.target}
Window: ${experiment.startDate} to ${experiment.endDate} (${experiment.durationDays} days)
Baseline Summary (before start): ${JSON.stringify(experiment.baselineSummary || {})}
Follow-up Summary (during experiment): ${JSON.stringify(experiment.followupSummary || {})}

Instructions:
- If baseline or follow-up data is empty for a metric, explicitly state that there is insufficient historical data to establish a comparison.
- Never fabricate missing numbers.
- Do not claim definitive causation without adequate sample sizes.
- Distinguish observed numerical differences from lifestyle interpretation.`;

  const { result: response } = await executeGeminiWithRetry(
    (model, abortSignal) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: { abortSignal },
      }),
    { stage: 'gemini_experiment_analysis' },
  );

  return response.text || 'Unable to generate experiment analysis.';
}
