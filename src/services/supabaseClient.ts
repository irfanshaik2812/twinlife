import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PublicConfig } from '../types/health';
import {
  createSafeSupabaseFetch,
  normalizeSupabaseUrl,
  resolveSupabaseUrl,
} from '../utils/supabaseUrl';

export { normalizeSupabaseUrl, resolveSupabaseUrl };

let clientInstance: SupabaseClient | null = null;
let initializedUrl = '';

export async function getSupabaseBrowserClient(): Promise<SupabaseClient | null> {
  let url = normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL || '');
  let anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (!url || !anonKey) {
    try {
      const res = await fetch('/api/config/public');
      if (res.ok) {
        const cfg = (await res.json()) as PublicConfig;
        url = url || normalizeSupabaseUrl(cfg.supabaseUrl || '');
        anonKey = anonKey || (cfg.supabaseAnonKey || '').trim();
      }
    } catch {
      // Ignore network error during initial config probe
    }
  }

  // Fallback to resolveSupabaseUrl if environment provided non-empty or partial URL
  const resolvedUrl = normalizeSupabaseUrl(url) || resolveSupabaseUrl(url);

  if (!resolvedUrl || !anonKey) {
    return null;
  }

  if (!clientInstance || initializedUrl !== resolvedUrl) {
    clientInstance = createClient(resolvedUrl, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: {
        fetch: createSafeSupabaseFetch(),
      },
    });
    initializedUrl = resolvedUrl;
  }

  return clientInstance;
}
