import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { parseGoogleTakeoutZip } from '../parsers/takeoutZipParser.ts';
import { getImportHistory } from '../services/healthDataService.ts';
import type { NormalizedHealthRecord } from '../../src/types/health.ts';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024, // 100 MB
    files: 1,
  },
});

const importRateMap = new Map<string, number[]>();

function checkImportRateLimit(userId: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (importRateMap.get(userId) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 15) return false;
  recent.push(now);
  importRateMap.set(userId, recent);
  return true;
}

/**
 * Stateless ZIP parser endpoint:
 * Extracts, detects format, normalizes, and validates genuine health measurements directly
 * WITHOUT requiring public.health_records or public.import_batches tables in Supabase.
 */
router.post('/zip', requireAuth, upload.single('archive'), async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    if (!checkImportRateLimit(userId)) {
      res.status(429).json({
        error: 'Too many ZIP imports in a short window. Please wait a few minutes.',
      });
      return;
    }

    const file = req.file;
    if (!file || !file.buffer) {
      res.status(400).json({ error: 'Please select a smartwatch or health .zip archive to upload.' });
      return;
    }

    const safeName = (file.originalname || 'health-archive.zip')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);

    const parsed = parseGoogleTakeoutZip(file.buffer, safeName, userId);

    if (parsed.points.length === 0) {
      res.status(422).json({
        error:
          'No valid health measurements were found inside this ZIP archive. Ensure the archive contains supported JSON or CSV health files.',
        report: parsed.report,
      });
      return;
    }

    const batchId = parsed.report.id || crypto.randomUUID();
    const records: NormalizedHealthRecord[] = parsed.points.map((pt) => ({
      id: pt.recordHash || crypto.randomUUID(),
      userId,
      metric: pt.metric,
      metricLabel: pt.metricLabel,
      value: pt.value,
      unit: pt.unit,
      recordedAt: pt.recordedAt,
      endTime: pt.endTime,
      source: pt.source,
      deviceName: pt.deviceName,
      dataTypeName: pt.dataTypeName,
      provenance: pt.provenance,
      batchId,
      recordHash: pt.recordHash,
    }));

    res.status(200).json({
      report: { ...parsed.report, id: batchId },
      records,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to process ZIP archive.',
    });
  }
});

router.get('/history', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const history = await getImportHistory(req.user!.id).catch(() => []);
    res.json({ history });
  } catch {
    res.json({ history: [] });
  }
});

router.get('/:id/report', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const history = await getImportHistory(req.user!.id).catch(() => []);
    const found = history.find((item) => item.id === req.params.id);
    if (!found) {
      res.status(404).json({ error: 'Import report not found.' });
      return;
    }
    res.json({ report: found });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load import report.',
    });
  }
});

export default router;
