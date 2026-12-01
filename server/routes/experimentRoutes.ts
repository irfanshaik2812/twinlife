import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { getSupabaseAdmin } from '../database/supabase.ts';
import { discoverExistingSchema } from '../services/schemaInspector.ts';
import { computeExperimentPeriods, listUserExperiments } from '../services/healthDataService.ts';
import { analyzeExperimentWithGemini, GeminiApiError } from '../integrations/gemini.ts';
import type { ExperimentRecord } from '../../src/types/health.ts';

const router = Router();

router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const experiments = await listUserExperiments(req.user!.id);
    res.json({ experiments });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load experiments.',
    });
  }
});

// Stateless Gemini experiment analysis supporting client IndexedDB / ZIP-backed experiments
router.post('/analyze', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as { experiment?: ExperimentRecord };
    const exp = body.experiment;
    if (!exp || !exp.name) {
      res.status(400).json({ error: 'Valid experiment payload is required for analysis.' });
      return;
    }

    const explanation = await analyzeExperimentWithGemini({
      ...exp,
      userId: req.user!.id,
    });

    res.json({
      experiment: {
        ...exp,
        aiExplanation: explanation,
      },
    });
  } catch (err) {
    if (err instanceof GeminiApiError) {
      res.status(err.statusCode).json({
        error: err.message,
        stage: 'gemini_experiment_analysis',
        retryable: err.retryable,
      });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Experiment analysis failed.';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: msg });
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const target = typeof body.target === 'string' ? body.target.trim() : '';
    const startDate = typeof body.startDate === 'string' ? body.startDate : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate : '';
    const durationDays = Number(body.durationDays) || 7;
    const metrics = Array.isArray(body.metrics) ? body.metrics.map(String) : ['steps'];

    if (!name || !startDate || !endDate) {
      res.status(400).json({ error: 'Experiment name, startDate, and endDate are required.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Supabase backend is not configured.' });
      return;
    }
    const schema = await discoverExistingSchema();
    if (!schema.experiments) {
      res.status(503).json({ error: 'No experiments table found in Supabase. Check Database Setup.' });
      return;
    }

    const { baselineSummary, followupSummary } = await computeExperimentPeriods(
      req.user!.id,
      startDate,
      endDate,
      durationDays,
      metrics,
    );

    const map = schema.experiments;
    const payload: Record<string, unknown> = {};
    payload[map.columns.userId || 'user_id'] = req.user!.id;
    if (map.columns.name) payload[map.columns.name] = name;
    if (map.columns.description) payload[map.columns.description] = description;
    if (map.columns.target) payload[map.columns.target] = target;
    if (map.columns.durationDays) payload[map.columns.durationDays] = durationDays;
    if (map.columns.startDate) payload[map.columns.startDate] = startDate;
    if (map.columns.endDate) payload[map.columns.endDate] = endDate;
    if (map.columns.metrics) payload[map.columns.metrics] = metrics;
    if (map.columns.status) payload[map.columns.status] = 'active';
    if (map.columns.baselineSummary) payload[map.columns.baselineSummary] = baselineSummary;
    if (map.columns.followupSummary) payload[map.columns.followupSummary] = followupSummary;

    const { data, error } = await admin.from(map.tableName).insert(payload).select('*').single();
    if (error) throw new Error(error.message);

    res.status(201).json({ experiment: data, baselineSummary, followupSummary });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to create experiment.',
    });
  }
});

router.patch('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Supabase backend is not configured.' });
      return;
    }
    const schema = await discoverExistingSchema();
    if (!schema.experiments) {
      res.status(503).json({ error: 'No experiments table found in Supabase.' });
      return;
    }

    const existingList = await listUserExperiments(req.user!.id);
    const current = existingList.find((e) => e.id === req.params.id);
    if (!current) {
      res.status(404).json({ error: 'Experiment not found.' });
      return;
    }

    const { baselineSummary, followupSummary } = await computeExperimentPeriods(
      req.user!.id,
      current.startDate,
      current.endDate,
      current.durationDays,
      current.metrics,
    );

    const map = schema.experiments;
    const body = req.body as { status?: string };
    const updates: Record<string, unknown> = {};
    if (body.status && map.columns.status) updates[map.columns.status] = body.status;
    if (map.columns.baselineSummary) updates[map.columns.baselineSummary] = baselineSummary;
    if (map.columns.followupSummary) updates[map.columns.followupSummary] = followupSummary;

    const { error } = await admin
      .from(map.tableName)
      .update(updates)
      .eq(map.columns.id || 'id', req.params.id)
      .eq(map.columns.userId || 'user_id', req.user!.id);

    if (error) throw new Error(error.message);

    const refreshed = (await listUserExperiments(req.user!.id)).find((e) => e.id === req.params.id);
    res.json({ experiment: refreshed });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to update experiment.',
    });
  }
});

router.post('/:id/analyze', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const experiments = await listUserExperiments(req.user!.id);
    const exp = experiments.find((e) => e.id === req.params.id);
    if (!exp) {
      res.status(404).json({ error: 'Experiment not found.' });
      return;
    }

    const { baselineSummary, followupSummary } = await computeExperimentPeriods(
      req.user!.id,
      exp.startDate,
      exp.endDate,
      exp.durationDays,
      exp.metrics,
    );

    const updatedExp = { ...exp, baselineSummary, followupSummary };
    const explanation = await analyzeExperimentWithGemini(updatedExp);

    const admin = getSupabaseAdmin();
    const schema = await discoverExistingSchema();
    if (admin && schema.experiments) {
      const map = schema.experiments;
      const updates: Record<string, unknown> = {};
      if (map.columns.baselineSummary) updates[map.columns.baselineSummary] = baselineSummary;
      if (map.columns.followupSummary) updates[map.columns.followupSummary] = followupSummary;
      if (map.columns.aiExplanation) updates[map.columns.aiExplanation] = explanation;
      await admin
        .from(map.tableName)
        .update(updates)
        .eq(map.columns.id || 'id', req.params.id)
        .eq(map.columns.userId || 'user_id', req.user!.id);
    }

    res.json({
      experiment: { ...updatedExp, aiExplanation: explanation },
    });
  } catch (err) {
    if (err instanceof GeminiApiError) {
      res.status(err.statusCode).json({
        error: err.message,
        stage: 'gemini_experiment_analysis',
        retryable: err.retryable,
      });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Experiment analysis failed.';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: msg });
  }
});

export default router;
