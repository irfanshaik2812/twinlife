import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeSecretValue } from '../config.ts';
import {
  DEFAULT_ELEVENLABS_VOICES,
  fetchElevenLabsVoices,
  resetElevenLabsVoicesCache,
} from '../integrations/elevenlabs.ts';

test('sanitizeSecretValue strips surrounding quotes, whitespace, and Bearer prefix', () => {
  assert.equal(sanitizeSecretValue('  "sk_abc123"  '), 'sk_abc123');
  assert.equal(sanitizeSecretValue("'sk_abc123'"), 'sk_abc123');
  assert.equal(sanitizeSecretValue('Bearer sk_abc123'), 'sk_abc123');
  assert.equal(sanitizeSecretValue('xi-api-key: sk_abc123'), 'sk_abc123');
  assert.equal(sanitizeSecretValue(undefined), '');
});

test('fetchElevenLabsVoices falls back silently on 401 missing_permissions without throwing', async () => {
  const prevKey = process.env.ELEVENLABS_API_KEY;
  process.env.ELEVENLABS_API_KEY = 'sk_test_missing_perm_1';
  resetElevenLabsVoicesCache();

  try {
    const result = await fetchElevenLabsVoices(async () => {
      return new Response(
        JSON.stringify({
          detail: {
            status: 'missing_permissions',
            message: 'The API key you used is missing the permission voices_read to execute this operation.',
          },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    });

    assert.equal(result.fallback, true);
    assert.equal(result.voiceListStatus, 'missing_permissions');
    assert.equal(result.warning, undefined);
    assert.deepEqual(result.voices, DEFAULT_ELEVENLABS_VOICES);
  } finally {
    resetElevenLabsVoicesCache();
    if (prevKey === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = prevKey;
  }
});

test('fetchElevenLabsVoices returns non-throwing fallback with warning on 401 invalid_api_key', async () => {
  const prevKey = process.env.ELEVENLABS_API_KEY;
  process.env.ELEVENLABS_API_KEY = 'sk_test_invalid_2';
  resetElevenLabsVoicesCache();

  try {
    const result = await fetchElevenLabsVoices(async () => {
      return new Response(
        JSON.stringify({
          detail: {
            status: 'invalid_api_key',
            message: 'Invalid API key',
          },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    });

    assert.equal(result.fallback, true);
    assert.equal(result.voiceListStatus, 'auth_error');
    assert.ok(result.warning && result.warning.includes('ELEVENLABS_API_KEY'));
    assert.deepEqual(result.voices, DEFAULT_ELEVENLABS_VOICES);
  } finally {
    resetElevenLabsVoicesCache();
    if (prevKey === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = prevKey;
  }
});
