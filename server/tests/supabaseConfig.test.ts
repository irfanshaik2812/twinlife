import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { normalizeSupabaseUrl } from '../config.ts';

test('normalizeSupabaseUrl strips /rest/v1/, trailing slashes, and subpaths', () => {
  assert.equal(normalizeSupabaseUrl('https://odnigvw.supabase.co/rest/v1/'), 'https://odnigvw.supabase.co');
  assert.equal(normalizeSupabaseUrl('https://hohpqvjyviscjodnigvw.supabase.co/rest/v1/'), 'https://hohpqvjyviscjodnigvw.supabase.co');
  assert.equal(normalizeSupabaseUrl('https://odnigvw.supabase.co/rest/v1'), 'https://odnigvw.supabase.co');
  assert.equal(normalizeSupabaseUrl('https://odnigvw.supabase.co/auth/v1/signup'), 'https://odnigvw.supabase.co');
  assert.equal(normalizeSupabaseUrl('  "https://odnigvw.supabase.co/"  '), 'https://odnigvw.supabase.co');
  assert.equal(normalizeSupabaseUrl('not-a-url'), '');
  assert.equal(normalizeSupabaseUrl(''), '');
});

test('Supabase client constructs /auth/v1/signup cleanly from normalized URL', async () => {
  const normalized = normalizeSupabaseUrl('https://odnigvw.supabase.co/rest/v1/');
  let capturedUrl = '';

  const client = createClient(normalized, 'test-anon-key-placeholder', {
    global: {
      fetch: async (input) => {
        capturedUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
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

  await client.auth.signUp({ email: 'unit-test@example.com', password: 'password123' });
  assert.equal(capturedUrl, 'https://odnigvw.supabase.co/auth/v1/signup');
});
