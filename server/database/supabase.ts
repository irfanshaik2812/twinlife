import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAnonKey, getSupabaseServiceRoleKey, getSupabaseUrl } from '../config.ts';
import { createSafeSupabaseFetch, normalizeSupabaseUrl } from '../../src/utils/supabaseUrl.ts';

let cachedAdminClient: SupabaseClient | null = null;
let cachedUrl = '';
let cachedServiceKey = '';

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = normalizeSupabaseUrl(getSupabaseUrl());
  const serviceKey = getSupabaseServiceRoleKey();
  if (!url || !serviceKey) return null;

  if (!cachedAdminClient || cachedUrl !== url || cachedServiceKey !== serviceKey) {
    cachedAdminClient = createClient(url, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      global: {
        fetch: createSafeSupabaseFetch(),
      },
    });
    cachedUrl = url;
    cachedServiceKey = serviceKey;
  }
  return cachedAdminClient;
}

export function getSupabaseUserClient(accessToken: string): SupabaseClient | null {
  const url = normalizeSupabaseUrl(getSupabaseUrl());
  const anonKey = getSupabaseAnonKey() || getSupabaseServiceRoleKey();
  if (!url || !anonKey) return null;

  return createClient(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      fetch: createSafeSupabaseFetch(),
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
