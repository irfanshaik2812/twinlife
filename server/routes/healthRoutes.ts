import crypto from 'crypto';
import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { getSupabaseAdmin } from '../database/supabase.ts';
import { discoverExistingSchema } from '../services/schemaInspector.ts';
import {
  buildMetricSummaries,
  fetchAllUserHealthRecords,
  getUserDevices,
  queryHealthRecords,
} from '../services/healthDataService.ts';
import {
  formatHealthRecordsAsCsv,
  formatHealthRecordsAsJson,
} from '../../src/utils/exportFormatter.ts';

const router = Router();

router.get('/summary', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const takeoutOnly = req.query.takeoutOnly === 'true';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const records = await queryHealthRecords(req.user!.id, {
      takeoutOnly,
      startDate,
      endDate,
      limit: 3000,
    });

    const summaries = buildMetricSummaries(records);
    const devices = await getUserDevices(req.user!.id);

    const timestamps = records.map((r) => r.recordedAt).sort();
    res.json({
      totalRecords: records.length,
      summaries,
      devices,
      dateRange: {
        start: timestamps[0] || null,
        end: timestamps[timestamps.length - 1] || null,
      },
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load health summary.',
    });
  }
});

router.get('/metrics', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const takeoutOnly = req.query.takeoutOnly === 'true';
    const records = await queryHealthRecords(req.user!.id, { takeoutOnly, limit: 3000 });
    const summaries = buildMetricSummaries(records);
    res.json({ metrics: summaries });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to discover metrics.',
    });
  }
});

router.get('/history', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const metric = typeof req.query.metric === 'string' ? req.query.metric : undefined;
    const device = typeof req.query.device === 'string' ? req.query.device : undefined;
    const batchId = typeof req.query.batchId === 'string' ? req.query.batchId : undefined;
    const takeoutOnly = req.query.takeoutOnly === 'true';
    const limit = Math.min(Number(req.query.limit) || 1000, 5000);

    const records = await queryHealthRecords(req.user!.id, {
      startDate,
      endDate,
      metric,
      device,
      batchId,
      takeoutOnly,
      limit,
    });

    res.json({ records, count: records.length });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to fetch historical records.',
    });
  }
});

router.get('/export', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    const metric = typeof req.query.metric === 'string' ? req.query.metric : undefined;
    const takeoutOnly = req.query.takeoutOnly === 'true';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const records = await fetchAllUserHealthRecords(req.user!.id, {
      metric,
      takeoutOnly,
      startDate,
      endDate,
    });

    const dateStr = new Date().toISOString().split('T')[0];

    if (format === 'csv') {
      const csvContent = formatHealthRecordsAsCsv(records);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="lifetwin-health-data-${dateStr}.csv"`,
      );
      res.send(csvContent);
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="lifetwin-health-data-${dateStr}.json"`,
    );
    res.send(
      formatHealthRecordsAsJson(records, {
        userId: req.user!.id,
        userEmail: req.user!.email,
        metric,
        takeoutOnly,
        startDate: startDate || null,
        endDate: endDate || null,
      }),
    );
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to export health records.',
    });
  }
});

router.get('/sources', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const devices = await getUserDevices(req.user!.id);
    res.json({ sources: devices });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to fetch device sources.',
    });
  }
});

// Genuine ESP32 DevKit V1 + MAX30102 hardware sensor ingest endpoint
router.post('/sensors/esp32', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const heartRate = body.heart_rate !== undefined ? Number(body.heart_rate) : null;
    const spo2 = body.spo2 !== undefined ? Number(body.spo2) : null;
    const deviceName =
      typeof body.device_name === 'string' && body.device_name.trim()
        ? body.device_name.trim().slice(0, 80)
        : 'ESP32 DevKit V1 (MAX30102)';

    if ((heartRate === null || !Number.isFinite(heartRate)) && (spo2 === null || !Number.isFinite(spo2))) {
      res.status(400).json({ error: 'Provide at least one valid numeric reading: heart_rate or spo2.' });
      return;
    }

    if (heartRate !== null && (heartRate < 25 || heartRate > 250)) {
      res.status(400).json({ error: 'heart_rate out of physiological sensor range (25-250 bpm).' });
      return;
    }
    if (spo2 !== null && (spo2 < 50 || spo2 > 100)) {
      res.status(400).json({ error: 'spo2 out of physiological sensor range (50-100%).' });
      return;
    }

    const nowIso = new Date().toISOString();
    const normalizedRecords: Array<{
      id: string;
      userId: string;
      metric: string;
      metricLabel: string;
      value: number;
      unit: string;
      recordedAt: string;
      endTime: null;
      source: string;
      deviceName: string;
      provenance: 'esp32_sensor';
      recordHash: string;
    }> = [];

    const pushNormalized = (metric: string, metricLabel: string, value: number, unit: string) => {
      const recordHash = crypto
        .createHash('sha256')
        .update(`${req.user!.id}|${deviceName}|${metric}|${nowIso}|${value}`)
        .digest('hex');
      normalizedRecords.push({
        id: recordHash,
        userId: req.user!.id,
        metric,
        metricLabel,
        value,
        unit,
        recordedAt: nowIso,
        endTime: null,
        source: 'esp32:max30102:wifi',
        deviceName,
        provenance: 'esp32_sensor',
        recordHash,
      });
    };

    if (heartRate !== null) pushNormalized('heart_rate', 'Heart Rate', heartRate, 'bpm');
    if (spo2 !== null) pushNormalized('spo2', 'SpO2', spo2, '%');

    const admin = getSupabaseAdmin();
    const schema = admin ? await discoverExistingSchema().catch(() => null) : null;

    if (admin && schema?.healthRecords) {
      const hMap = schema.healthRecords;
      const inserts = normalizedRecords.map((rec) => {
        const row: Record<string, unknown> = {};
        row[hMap.columns.userId || 'user_id'] = req.user!.id;
        if (hMap.columns.metric) row[hMap.columns.metric] = rec.metric;
        if (hMap.columns.metricLabel) row[hMap.columns.metricLabel] = rec.metricLabel;
        if (hMap.columns.value) row[hMap.columns.value] = rec.value;
        if (hMap.columns.unit) row[hMap.columns.unit] = rec.unit;
        if (hMap.columns.recordedAt) row[hMap.columns.recordedAt] = rec.recordedAt;
        if (hMap.columns.source) row[hMap.columns.source] = rec.source;
        if (hMap.columns.deviceName) row[hMap.columns.deviceName] = rec.deviceName;
        if (hMap.columns.provenance) row[hMap.columns.provenance] = rec.provenance;
        if (hMap.columns.recordHash) row[hMap.columns.recordHash] = rec.recordHash;
        return row;
      });
      const { error } = await admin.from(hMap.tableName).insert(inserts);
      if (error) throw new Error(error.message);
      res.status(201).json({
        recorded: inserts.length,
        timestamp: nowIso,
        deviceName,
        records: normalizedRecords,
        storageMode: 'supabase',
      });
      return;
    }

    res.status(201).json({
      recorded: normalizedRecords.length,
      timestamp: nowIso,
      deviceName,
      records: normalizedRecords,
      storageMode: 'browser_local',
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to store ESP32 sensor reading.',
    });
  }
});

router.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const admin = getSupabaseAdmin();
    if (!admin) {
      res.json({ notifications: [] });
      return;
    }
    const schema = await discoverExistingSchema();
    if (!schema.notifications) {
      res.json({ notifications: [] });
      return;
    }
    const map = schema.notifications;
    const { data } = await admin
      .from(map.tableName)
      .select('*')
      .eq(map.columns.userId || 'user_id', req.user!.id)
      .order(map.columns.createdAt || 'created_at', { ascending: false })
      .limit(30);
    res.json({ notifications: data || [] });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load notifications.',
    });
  }
});

export default router;
