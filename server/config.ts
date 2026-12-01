import type { ConfigStatus, PublicConfig } from '../src/types/health.ts';
import { normalizeSupabaseUrl, resolveSupabaseUrl } from '../src/utils/supabaseUrl.ts';

export { normalizeSupabaseUrl, resolveSupabaseUrl };

export function sanitizeSecretValue(raw: string | undefined): string {
  let cleaned = (raw || '').trim();
  while (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  cleaned = cleaned.replace(/^(?:Bearer|xi-api-key)\s*:?\s+/i, '').trim();
  return cleaned;
}

export function getSupabaseUrl(): string {
  const raw = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  return normalizeSupabaseUrl(raw);
}

export function getSupabaseAnonKey(): string {
  return sanitizeSecretValue(process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY);
}

export function getSupabaseServiceRoleKey(): string {
  return sanitizeSecretValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function getGeminiApiKey(): string {
  return sanitizeSecretValue(process.env.GEMINI_API_KEY);
}

export function getElevenLabsApiKey(): string {
  return sanitizeSecretValue(process.env.ELEVENLABS_API_KEY);
}

export function getPublicConfig(): PublicConfig {
  return {
    supabaseUrl: getSupabaseUrl(),
    supabaseAnonKey: getSupabaseAnonKey(),
  };
}

export function getConfigStatus(): ConfigStatus {
  const missingVars: string[] = [];
  const supabaseUrl = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  const serviceKey = getSupabaseServiceRoleKey();
  const geminiKey = getGeminiApiKey();
  const elevenKey = getElevenLabsApiKey();

  if (!supabaseUrl) missingVars.push('SUPABASE_URL (or VITE_SUPABASE_URL)');
  if (!anonKey) missingVars.push('VITE_SUPABASE_ANON_KEY');
  if (!serviceKey) missingVars.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!geminiKey) missingVars.push('GEMINI_API_KEY');
  if (!elevenKey) missingVars.push('ELEVENLABS_API_KEY');

  return {
    supabaseConfigured: Boolean(supabaseUrl && anonKey),
    supabaseAdminConfigured: Boolean(supabaseUrl && serviceKey),
    geminiConfigured: Boolean(geminiKey),
    elevenlabsConfigured: Boolean(elevenKey),
    missingVars,
  };
}
