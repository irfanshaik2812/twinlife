import { getElevenLabsApiKey } from '../config.ts';

const ELEVENLABS_BASE = 'https://api.elevenlabs.io/v1';

export interface ElevenLabsVoice {
  voice_id: string;
  name: string;
  category?: string;
  preview_url?: string;
  labels?: Record<string, string>;
}

export type ElevenLabsErrorCategory =
  | 'config_error'
  | 'auth_error'
  | 'rate_limited'
  | 'service_unavailable'
  | 'bad_request'
  | 'network_timeout'
  | 'internal_error';

export class ElevenLabsApiError extends Error {
  readonly statusCode: number;
  readonly errorCategory: ElevenLabsErrorCategory;
  readonly retryable: boolean;

  constructor(
    message: string,
    statusCode: number,
    errorCategory: ElevenLabsErrorCategory,
    retryable = false,
  ) {
    super(message);
    this.name = 'ElevenLabsApiError';
    this.statusCode = statusCode;
    this.errorCategory = errorCategory;
    this.retryable = retryable;
  }
}

export interface ElevenLabsVoicesResult {
  voices: ElevenLabsVoice[];
  fallback: boolean;
  voiceListStatus: 'ok' | 'missing_permissions' | 'auth_error' | 'unavailable';
  warning?: string;
}

export const DEFAULT_ELEVENLABS_VOICES: ElevenLabsVoice[] = [
  { voice_id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', category: 'premade' },
  { voice_id: '29vD33N1CtxCmqQRPOHJ', name: 'Drew', category: 'premade' },
  { voice_id: '2EiwWnXFnvU5JabPnv8n', name: 'Clyde', category: 'premade' },
  { voice_id: '5Q0t7uMcjvnagumLfvZi', name: 'Paul', category: 'premade' },
  { voice_id: 'AZnzlk1XvdvUeBnXmlld', name: 'Domi', category: 'premade' },
  { voice_id: 'EXAVITQu4vr4xnSDxMaL', name: 'Bella', category: 'premade' },
  { voice_id: 'ErXwobaYiN019PkySvjV', name: 'Antoni', category: 'premade' },
  { voice_id: 'MF3mGyEYCl7XYWbV9V6O', name: 'Elli', category: 'premade' },
  { voice_id: 'TxGEqnHWrfWFTfGW9XjX', name: 'Josh', category: 'premade' },
  { voice_id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', category: 'premade' },
];

interface ParsedElevenLabsErrorDetail {
  detailStatus?: string;
  detailMessage?: string;
}

async function parseElevenLabsErrorBody(res: Response): Promise<ParsedElevenLabsErrorDetail> {
  try {
    const rawText = await res.text();
    if (!rawText) return {};
    const json = JSON.parse(rawText) as {
      detail?: { status?: string; message?: string } | string;
    };
    if (typeof json.detail === 'string') {
      return { detailMessage: json.detail };
    }
    if (json.detail && typeof json.detail === 'object') {
      return {
        detailStatus: json.detail.status,
        detailMessage: json.detail.message,
      };
    }
    return {};
  } catch {
    return {};
  }
}

function logElevenLabsDiagnostic(info: {
  stage: string;
  httpStatus: number;
  durationMs: number;
  errorCategory: string;
}): void {
  if (info.httpStatus === 200) {
    console.info(
      `[LifeTwin] stage=${info.stage} provider=elevenlabs httpStatus=200 durationMs=${info.durationMs} mode=${info.errorCategory}`,
    );
    return;
  }
  console.warn(
    `[LifeTwin Diagnostic] stage=${info.stage} provider=elevenlabs httpStatus=${info.httpStatus} durationMs=${info.durationMs} errorCategory=${info.errorCategory}`,
  );
}

function classifyHttpError(
  status: number,
  stageLabel: string,
  parsed?: ParsedElevenLabsErrorDetail,
): ElevenLabsApiError {
  if (status === 401 || status === 403) {
    const detail = parsed?.detailStatus === 'missing_permissions'
      ? 'The ElevenLabs API key is missing required voice permissions.'
      : parsed?.detailMessage || 'Check ELEVENLABS_API_KEY in Secrets.';
    return new ElevenLabsApiError(
      `ElevenLabs ${stageLabel} authentication failed (HTTP ${status}). ${detail}`,
      status,
      'auth_error',
      false,
    );
  }
  if (status === 429) {
    return new ElevenLabsApiError(
      `ElevenLabs ${stageLabel} quota or rate limit reached (HTTP 429).`,
      429,
      'rate_limited',
      true,
    );
  }
  if (status === 502 || status === 503 || status === 504) {
    return new ElevenLabsApiError(
      `ElevenLabs ${stageLabel} is temporarily unavailable (HTTP ${status}).`,
      status,
      'service_unavailable',
      true,
    );
  }
  if (status === 400 || status === 422) {
    return new ElevenLabsApiError(
      `ElevenLabs ${stageLabel} rejected the audio/text payload (HTTP ${status}).`,
      status,
      'bad_request',
      false,
    );
  }
  return new ElevenLabsApiError(
    `ElevenLabs ${stageLabel} failed (HTTP ${status}).`,
    status >= 400 ? status : 500,
    'internal_error',
    status >= 500,
  );
}

let cachedVoicesEntry: { keyFingerprint: string; expiresAt: number; result: ElevenLabsVoicesResult } | null = null;

function fingerprintKey(key: string): string {
  return `${key.length}:${key.slice(0, 4)}:${key.slice(-2)}`;
}

export function resetElevenLabsVoicesCache(): void {
  cachedVoicesEntry = null;
}

export async function fetchElevenLabsVoices(
  fetchImpl: typeof fetch = fetch,
): Promise<ElevenLabsVoicesResult> {
  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    return {
      voices: DEFAULT_ELEVENLABS_VOICES,
      fallback: true,
      voiceListStatus: 'unavailable',
      warning: 'ELEVENLABS_API_KEY is not configured. Using default voice presets and browser speech fallback.',
    };
  }

  const keyFp = fingerprintKey(apiKey);
  if (cachedVoicesEntry && cachedVoicesEntry.keyFingerprint === keyFp && Date.now() < cachedVoicesEntry.expiresAt) {
    return cachedVoicesEntry.result;
  }

  const startedAt = Date.now();
  try {
    const res = await fetchImpl(`${ELEVENLABS_BASE}/voices`, {
      headers: {
        'xi-api-key': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      const parsed = await parseElevenLabsErrorBody(res);
      if (res.status === 401 || res.status === 403) {
        const isMissingPerm =
          parsed.detailStatus === 'missing_permissions' ||
          Boolean(parsed.detailMessage?.toLowerCase().includes('voices_read'));
        const fallbackResult: ElevenLabsVoicesResult = {
          voices: DEFAULT_ELEVENLABS_VOICES,
          fallback: true,
          voiceListStatus: isMissingPerm ? 'missing_permissions' : 'auth_error',
          warning: isMissingPerm
            ? undefined
            : 'ElevenLabs rejected ELEVENLABS_API_KEY when loading custom voices. Default voice presets and browser speech fallback are active.',
        };
        cachedVoicesEntry = {
          keyFingerprint: keyFp,
          expiresAt: Date.now() + 5 * 60_000,
          result: fallbackResult,
        };
        logElevenLabsDiagnostic({
          stage: 'elevenlabs_voices',
          httpStatus: 200,
          durationMs: Date.now() - startedAt,
          errorCategory: isMissingPerm ? 'fallback_missing_voices_permission' : 'fallback_default_voices',
        });
        return fallbackResult;
      }

      const fallbackResult: ElevenLabsVoicesResult = {
        voices: DEFAULT_ELEVENLABS_VOICES,
        fallback: true,
        voiceListStatus: 'unavailable',
        warning: `ElevenLabs voice catalog temporarily unavailable (HTTP ${res.status}). Using default voice presets.`,
      };
      logElevenLabsDiagnostic({
        stage: 'elevenlabs_voices',
        httpStatus: 200,
        durationMs: Date.now() - startedAt,
        errorCategory: 'fallback_default_voices',
      });
      return fallbackResult;
    }

    const data = (await res.json()) as { voices?: ElevenLabsVoice[] };
    const voices = (data.voices || []).map((v) => ({
      voice_id: v.voice_id,
      name: v.name,
      category: v.category,
      preview_url: v.preview_url,
      labels: v.labels,
    }));

    const result: ElevenLabsVoicesResult = {
      voices: voices.length > 0 ? voices : DEFAULT_ELEVENLABS_VOICES,
      fallback: voices.length === 0,
      voiceListStatus: 'ok',
    };
    cachedVoicesEntry = {
      keyFingerprint: keyFp,
      expiresAt: Date.now() + 5 * 60_000,
      result,
    };

    logElevenLabsDiagnostic({
      stage: 'elevenlabs_voices',
      httpStatus: 200,
      durationMs: Date.now() - startedAt,
      errorCategory: 'none',
    });

    return result;
  } catch (err) {
    if (err instanceof ElevenLabsApiError) throw err;
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    logElevenLabsDiagnostic({
      stage: 'elevenlabs_voices',
      httpStatus: 200,
      durationMs: Date.now() - startedAt,
      errorCategory: isTimeout ? 'fallback_timeout' : 'fallback_default_voices',
    });
    return {
      voices: DEFAULT_ELEVENLABS_VOICES,
      fallback: true,
      voiceListStatus: 'unavailable',
      warning: 'Could not reach ElevenLabs voice catalog. Using default voice presets.',
    };
  }
}

export async function speechToTextElevenLabs(
  audioBuffer: Buffer,
  mimeType: string,
): Promise<{ text: string; languageCode?: string }> {
  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    throw new ElevenLabsApiError(
      'ELEVENLABS_API_KEY is not configured.',
      503,
      'config_error',
      false,
    );
  }

  const form = new FormData();
  const ext = mimeType.includes('wav') ? 'wav' : mimeType.includes('mp4') ? 'mp4' : 'webm';
  const blob = new Blob([new Uint8Array(audioBuffer)], { type: mimeType || 'audio/webm' });
  form.append('file', blob, `recording.${ext}`);
  form.append('model_id', 'scribe_v1');

  const startedAt = Date.now();
  try {
    const res = await fetch(`${ELEVENLABS_BASE}/speech-to-text`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
      },
      body: form,
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) {
      const parsed = await parseElevenLabsErrorBody(res);
      const apiErr = classifyHttpError(res.status, 'STT', parsed);
      logElevenLabsDiagnostic({
        stage: 'elevenlabs_stt',
        httpStatus: res.status,
        durationMs: Date.now() - startedAt,
        errorCategory: apiErr.errorCategory,
      });
      throw apiErr;
    }

    const json = (await res.json()) as { text?: string; language_code?: string };
    logElevenLabsDiagnostic({
      stage: 'elevenlabs_stt',
      httpStatus: 200,
      durationMs: Date.now() - startedAt,
      errorCategory: 'none',
    });

    return {
      text: (json.text || '').trim(),
      languageCode: json.language_code,
    };
  } catch (err) {
    if (err instanceof ElevenLabsApiError) throw err;
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    logElevenLabsDiagnostic({
      stage: 'elevenlabs_stt',
      httpStatus: isTimeout ? 504 : 500,
      durationMs: Date.now() - startedAt,
      errorCategory: isTimeout ? 'network_timeout' : 'internal_error',
    });
    throw new ElevenLabsApiError(
      isTimeout ? 'ElevenLabs STT request timed out.' : 'Speech recognition request failed.',
      isTimeout ? 504 : 500,
      isTimeout ? 'network_timeout' : 'internal_error',
      true,
    );
  }
}

export async function textToSpeechElevenLabs(
  text: string,
  voiceId = '21m00Tcm4TlvDq8ikWAM',
): Promise<Buffer> {
  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    throw new ElevenLabsApiError(
      'ELEVENLABS_API_KEY is not configured.',
      503,
      'config_error',
      false,
    );
  }

  const safeVoiceId = voiceId.replace(/[^a-zA-Z0-9_-]/g, '') || '21m00Tcm4TlvDq8ikWAM';
  const startedAt = Date.now();

  try {
    const res = await fetch(`${ELEVENLABS_BASE}/text-to-speech/${safeVoiceId}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: text.slice(0, 2500),
        model_id: 'eleven_flash_v2_5',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
        },
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) {
      const parsed = await parseElevenLabsErrorBody(res);
      const apiErr = classifyHttpError(res.status, 'TTS', parsed);
      logElevenLabsDiagnostic({
        stage: 'elevenlabs_tts',
        httpStatus: res.status,
        durationMs: Date.now() - startedAt,
        errorCategory: apiErr.errorCategory,
      });
      throw apiErr;
    }

    const arrayBuffer = await res.arrayBuffer();
    logElevenLabsDiagnostic({
      stage: 'elevenlabs_tts',
      httpStatus: 200,
      durationMs: Date.now() - startedAt,
      errorCategory: 'none',
    });

    return Buffer.from(arrayBuffer);
  } catch (err) {
    if (err instanceof ElevenLabsApiError) throw err;
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    logElevenLabsDiagnostic({
      stage: 'elevenlabs_tts',
      httpStatus: isTimeout ? 504 : 500,
      durationMs: Date.now() - startedAt,
      errorCategory: isTimeout ? 'network_timeout' : 'internal_error',
    });
    throw new ElevenLabsApiError(
      isTimeout ? 'ElevenLabs TTS request timed out.' : 'Text-to-speech request failed.',
      isTimeout ? 504 : 500,
      isTimeout ? 'network_timeout' : 'internal_error',
      true,
    );
  }
}
