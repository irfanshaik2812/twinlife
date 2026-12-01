import { Router } from 'express';
import { getConfigStatus, getPublicConfig } from '../config.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { discoverExistingSchema, formatInspectionSummary } from '../services/schemaInspector.ts';
import { getUserRecordCounts } from '../services/healthDataService.ts';

const router = Router();

router.get('/public', (_req, res) => {
  res.json(getPublicConfig());
});

router.get('/status', (_req, res) => {
  res.json(getConfigStatus());
});

router.get('/inspect-db', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const forceRefresh = req.query.refresh === '1';
    const schema = await discoverExistingSchema(forceRefresh);
    const counts = await getUserRecordCounts(req.user!.id, schema);
    res.json(formatInspectionSummary(schema, counts));
  } catch (err) {
    res.status(500).json({
      connected: false,
      tablesDiscovered: [],
      mappings: {},
      userRecordCounts: {},
      recommendedAdditiveSql: [],
      error: err instanceof Error ? err.message : 'Unable to inspect Supabase schema.',
    });
  }
});

export default router;
