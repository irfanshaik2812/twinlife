import { api } from './api';
import { deduplicateHealthRecords, loadUserLocalDataset } from './localHealthStore';
import {
  formatHealthRecordsAsCsv,
  formatHealthRecordsAsJson,
} from '../utils/exportFormatter';
import type { NormalizedHealthRecord } from '../types/health';

export type ExportFormat = 'csv' | 'json';

export { formatHealthRecordsAsCsv, formatHealthRecordsAsJson };

/**
 * Collects all health records for the current user from local IndexedDB (imported ZIP + sensors)
 * merged cleanly with any optional backend records.
 */
export async function fetchAllCurrentUserHealthRecords(
  userId: string,
  metric?: string,
): Promise<NormalizedHealthRecord[]> {
  const [localDataset, remoteRes] = await Promise.all([
    loadUserLocalDataset(userId),
    api.getHealthHistory({ limit: 5000 }).catch(() => ({ records: [] })),
  ]);

  let { merged } = deduplicateHealthRecords(
    localDataset.records,
    remoteRes.records || [],
  );

  if (metric && metric !== 'all') {
    merged = merged.filter((r) => r.metric === metric);
  }

  return merged;
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
}

/**
 * Exports all health records for the current user as formatted CSV or JSON and triggers download.
 */
export async function exportUserHealthData(
  userId: string | undefined,
  userEmail: string | undefined,
  format: ExportFormat,
  metric?: string,
): Promise<void> {
  if (!userId) {
    await api.downloadHealthDataExport(format, metric);
    return;
  }

  const records = await fetchAllCurrentUserHealthRecords(userId, metric);
  if (records.length === 0) {
    throw new Error('No health records available to export yet. Import a smartwatch ZIP archive first.');
  }

  const dateStr = new Date().toISOString().split('T')[0];

  if (format === 'csv') {
    const csv = formatHealthRecordsAsCsv(records);
    triggerFileDownload(csv, `lifetwin-health-data-${dateStr}.csv`, 'text/csv;charset=utf-8;');
    return;
  }

  const json = formatHealthRecordsAsJson(records, {
    userId,
    userEmail: userEmail || '',
    metric,
  });
  triggerFileDownload(json, `lifetwin-health-data-${dateStr}.json`, 'application/json;charset=utf-8;');
}
