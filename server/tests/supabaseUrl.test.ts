import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import {
  buildSupabaseAuthEndpoint,
  DEFAULT_SUPABASE_URL,
  normalizeSupabaseUrl,
  resolveSupabaseUrl,
} from '../../src/utils/supabaseUrl.ts';

test('normalizeSupabaseUrl strips /rest/v1/, /auth/v1/, trailing slashes, and quotes', () => {
  assert.equal(normalizeSupabaseUrl('https://odnigvw.supabase.co/rest/v1/'), 'https://odnigvw.supabase.co');
  assert.equal(normalizeSupabaseUrl('https://odnigvw.supabase.co/rest/v1'), 'https://odnigvw.supabase.co');
  assert.equal(normalizeSupabaseUrl('https://odnigvw.supabase.co/auth/v1/signup'), 'https://odnigvw.supabase.co');
  assert.equal(normalizeSupabaseUrl(' "https://odnigvw.supabase.co///" '), 'https://odnigvw.supabase.co');
  assert.equal(normalizeSupabaseUrl('odnigvw.supabase.co/rest/v1/'), 'https://odnigvw.supabase.co');
  assert.equal(normalizeSupabaseUrl(''), '');
});

test('resolveSupabaseUrl returns exact project root URL when unset or dirty', () => {
  assert.equal(resolveSupabaseUrl(''), DEFAULT_SUPABASE_URL);
  assert.equal(resolveSupabaseUrl('https://odnigvw.supabase.co/rest/v1/'), 'https://odnigvw.supabase.co');
  assert.equal(
    buildSupabaseAuthEndpoint('https://odnigvw.supabase.co/rest/v1/', '/auth/v1/signup'),
    'https://odnigvw.supabase.co/auth/v1/signup',
  );
});

test('Supabase client initialized with normalized root URL calls /auth/v1/signup cleanly', async () => {
  let capturedUrl = '';
  let capturedMethod = '';

  const rootUrl = resolveSupabaseUrl('https://odnigvw.supabase.co/rest/v1/');
  const client = createClient(rootUrl, 'test-anon-placeholder', {
    global: {
      fetch: async (url, init) => {
        capturedUrl = String(url);
        capturedMethod = init?.method || 'GET';
        return new Response(JSON.stringify({ user: null, session: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  await client.auth.signUp({
    email: 'verify@example.com',
    password: 'password123',
  });

  assert.equal(capturedMethod, 'POST');
  assert.equal(capturedUrl, 'https://odnigvw.supabase.co/auth/v1/signup');
});
