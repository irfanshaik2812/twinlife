import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyGeminiError,
  executeGeminiWithRetry,
  FALLBACK_GEMINI_MODEL,
  GeminiApiError,
  PRIMARY_GEMINI_MODEL,
} from '../integrations/gemini.ts';

test('classifyGeminiError detects HTTP 503 UNAVAILABLE overload as retryable', () => {
  const err = new Error(
    '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}',
  );
  const classified = classifyGeminiError(err);
  assert.equal(classified.statusCode, 503);
  assert.equal(classified.errorCategory, 'service_unavailable');
  assert.equal(classified.retryable, true);
});

test('classifyGeminiError marks 401/403/400 as non-retryable', () => {
  const authErr = Object.assign(new Error('API key not valid'), { status: 403 });
  const cAuth = classifyGeminiError(authErr);
  assert.equal(cAuth.statusCode, 403);
  assert.equal(cAuth.retryable, false);
  assert.equal(cAuth.errorCategory, 'auth_error');

  const badReq = Object.assign(new Error('INVALID_ARGUMENT: bad schema'), { status: 400 });
  const cBad = classifyGeminiError(badReq);
  assert.equal(cBad.statusCode, 400);
  assert.equal(cBad.retryable, false);
});

test('executeGeminiWithRetry retries up to 3 times on 503 and succeeds on 3rd attempt', async () => {
  let calls = 0;
  const delays: number[] = [];

  const res = await executeGeminiWithRetry(
    async (model) => {
      calls++;
      assert.equal(model, PRIMARY_GEMINI_MODEL);
      if (calls < 3) {
        throw Object.assign(new Error('503 UNAVAILABLE: high demand'), { status: 503 });
      }
      return { ok: true };
    },
    {
      stage: 'test_retry',
      maxRetries: 3,
      baseDelayMs: 100,
      sleepFn: async (ms) => {
        delays.push(ms);
      },
    },
  );

  assert.equal(calls, 3);
  assert.equal(delays.length, 2);
  assert.ok(delays[1] > delays[0]); // exponential backoff verified
  assert.deepEqual(res.result, { ok: true });
  assert.equal(res.modelUsed, PRIMARY_GEMINI_MODEL);
});

test('executeGeminiWithRetry falls back to secondary model only after primary exhausts 503 retries', async () => {
  const modelsCalled: string[] = [];

  const res = await executeGeminiWithRetry(
    async (model) => {
      modelsCalled.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
      }
      return 'fallback-ok';
    },
    {
      stage: 'test_fallback',
      maxRetries: 3,
      baseDelayMs: 10,
      sleepFn: async () => {},
    },
  );

  assert.deepEqual(modelsCalled, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
  ]);
  assert.equal(res.result, 'fallback-ok');
  assert.equal(res.modelUsed, FALLBACK_GEMINI_MODEL);
});

test('executeGeminiWithRetry does NOT retry auth errors (401/403)', async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      executeGeminiWithRetry(
        async () => {
          calls++;
          throw Object.assign(new Error('UNAUTHENTICATED'), { status: 401 });
        },
        {
          stage: 'test_no_retry_auth',
          maxRetries: 3,
          sleepFn: async () => {},
        },
      ),
    (err: unknown) => {
      assert.ok(err instanceof GeminiApiError);
      assert.equal(err.statusCode, 401);
      assert.equal(err.retryable, false);
      return true;
    },
  );
  assert.equal(calls, 1);
});
