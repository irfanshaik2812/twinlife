import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { api } from '../services/api';
import {
  clearUserLocalDataset,
  deduplicateHealthRecords,
  loadUserLocalDataset,
  saveUserLocalDataset,
} from '../services/localHealthStore';
import {
  buildMetricSummariesFromRecords,
  computeExperimentPeriodsFromRecords,
  deriveDevicesFromRecords,
  isZipImportedProvenance,
} from '../utils/healthMetrics';
import type {
  DeviceConnectionInfo,
  ExperimentRecord,
  ImportReport,
  MetricSummaryCard,
  NormalizedHealthRecord,
} from '../types/health';

interface HealthDataContextValue {
  loading: boolean;
  records: NormalizedHealthRecord[];
  zipRecords: NormalizedHealthRecord[];
  summaries: MetricSummaryCard[];
  zipSummaries: MetricSummaryCard[];
  devices: DeviceConnectionInfo[];
  importHistory: ImportReport[];
  experiments: ExperimentRecord[];
  dateRange: { start: string | null; end: string | null };
  addImportedBatch: (report: ImportReport, newRecords: NormalizedHealthRecord[]) => Promise<ImportReport>;
  addSensorRecords: (newRecords: NormalizedHealthRecord[]) => Promise<void>;
  createExperimentLocal: (payload: {
    name: string;
    description: string;
    target: string;
    durationDays: number;
    startDate: string;
    endDate: string;
    metrics: string[];
  }) => Promise<ExperimentRecord>;
  updateExperimentLocal: (id: string, payload: { status?: ExperimentRecord['status'] }) => Promise<ExperimentRecord>;
  analyzeExperimentLocal: (id: string) => Promise<ExperimentRecord>;
  clearLocalData: () => Promise<void>;
  refreshData: () => Promise<void>;
}

const HealthDataContext = createContext<HealthDataContextValue | null>(null);

export function HealthDataProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<NormalizedHealthRecord[]>([]);
  const [importHistory, setImportHistory] = useState<ImportReport[]>([]);
  const [experiments, setExperiments] = useState<ExperimentRecord[]>([]);

  const loadAllForUser = useCallback(async (userId: string) => {
    setLoading(true);
    try {
      const [localData, remoteHistoryRes, remoteExpRes, remoteImportHistRes] = await Promise.all([
        loadUserLocalDataset(userId),
        api.getHealthHistory({ limit: 2000 }).catch(() => ({ records: [] })),
        api.listExperiments().catch(() => ({ experiments: [] })),
        api.getImportHistory().catch(() => ({ history: [] })),
      ]);

      const { merged } = deduplicateHealthRecords(
        localData.records,
        remoteHistoryRes.records || [],
      );

      const mergedImports = [...localData.importHistory];
      for (const rep of remoteImportHistRes.history || []) {
        if (!mergedImports.some((m) => m.id && m.id === rep.id)) {
          mergedImports.push(rep);
        }
      }
      mergedImports.sort((a, b) => b.importedAt.localeCompare(a.importedAt));

      const mergedExperiments = [...localData.experiments];
      for (const exp of remoteExpRes.experiments || []) {
        if (!mergedExperiments.some((m) => m.id === exp.id)) {
          mergedExperiments.push(exp);
        }
      }
      mergedExperiments.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      setRecords(merged);
      setImportHistory(mergedImports);
      setExperiments(mergedExperiments);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setRecords([]);
      setImportHistory([]);
      setExperiments([]);
      setLoading(false);
      return;
    }
    void loadAllForUser(user.id);
  }, [user?.id, loadAllForUser]);

  const addImportedBatch = useCallback(
    async (report: ImportReport, newRecords: NormalizedHealthRecord[]): Promise<ImportReport> => {
      if (!user?.id) throw new Error('You must be signed in to import health archives.');
      const current = await loadUserLocalDataset(user.id);
      const { merged, addedCount, duplicateCount } = deduplicateHealthRecords(
        current.records,
        newRecords,
      );

      const finalReport: ImportReport = {
        ...report,
        id: report.id || `zip-${Date.now()}`,
        importedRecords: addedCount,
        duplicateRecords: (report.duplicateRecords || 0) + duplicateCount,
      };

      const nextHistory = [finalReport, ...current.importHistory];
      await saveUserLocalDataset({
        userId: user.id,
        records: merged,
        importHistory: nextHistory,
        experiments: current.experiments,
        updatedAt: new Date().toISOString(),
      });

      setRecords(merged);
      setImportHistory(nextHistory);
      return finalReport;
    },
    [user?.id],
  );

  const addSensorRecords = useCallback(
    async (newRecords: NormalizedHealthRecord[]) => {
      if (!user?.id || newRecords.length === 0) return;
      const current = await loadUserLocalDataset(user.id);
      const { merged } = deduplicateHealthRecords(current.records, newRecords);
      await saveUserLocalDataset({
        userId: user.id,
        records: merged,
        importHistory: current.importHistory,
        experiments: current.experiments,
        updatedAt: new Date().toISOString(),
      });
      setRecords(merged);
    },
    [user?.id],
  );

  const createExperimentLocal = useCallback(
    async (payload: {
      name: string;
      description: string;
      target: string;
      durationDays: number;
      startDate: string;
      endDate: string;
      metrics: string[];
    }): Promise<ExperimentRecord> => {
      if (!user?.id) throw new Error('Authentication required.');
      const { baselineSummary, followupSummary } = computeExperimentPeriodsFromRecords(
        records,
        payload.startDate,
        payload.endDate,
        payload.durationDays,
        payload.metrics,
      );

      const newExp: ExperimentRecord = {
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        userId: user.id,
        name: payload.name,
        description: payload.description,
        target: payload.target,
        durationDays: payload.durationDays,
        startDate: payload.startDate,
        endDate: payload.endDate,
        metrics: payload.metrics,
        status: 'active',
        baselineSummary,
        followupSummary,
        aiExplanation: null,
        createdAt: new Date().toISOString(),
      };

      const current = await loadUserLocalDataset(user.id);
      const nextExperiments = [newExp, ...current.experiments];
      await saveUserLocalDataset({
        userId: user.id,
        records: current.records,
        importHistory: current.importHistory,
        experiments: nextExperiments,
        updatedAt: new Date().toISOString(),
      });
      setExperiments(nextExperiments);
      return newExp;
    },
    [user?.id, records],
  );

  const updateExperimentLocal = useCallback(
    async (
      id: string,
      payload: { status?: ExperimentRecord['status'] },
    ): Promise<ExperimentRecord> => {
      if (!user?.id) throw new Error('Authentication required.');
      const target = experiments.find((e) => e.id === id);
      if (!target) throw new Error('Experiment not found.');

      const { baselineSummary, followupSummary } = computeExperimentPeriodsFromRecords(
        records,
        target.startDate,
        target.endDate,
        target.durationDays,
        target.metrics,
      );

      const updated: ExperimentRecord = {
        ...target,
        status: payload.status || target.status,
        baselineSummary,
        followupSummary,
      };

      const current = await loadUserLocalDataset(user.id);
      const nextExperiments = current.experiments.map((e) => (e.id === id ? updated : e));
      await saveUserLocalDataset({
        userId: user.id,
        records: current.records,
        importHistory: current.importHistory,
        experiments: nextExperiments,
        updatedAt: new Date().toISOString(),
      });
      setExperiments(nextExperiments);
      return updated;
    },
    [user?.id, experiments, records],
  );

  const analyzeExperimentLocal = useCallback(
    async (id: string): Promise<ExperimentRecord> => {
      if (!user?.id) throw new Error('Authentication required.');
      const target = experiments.find((e) => e.id === id);
      if (!target) throw new Error('Experiment not found.');

      const { baselineSummary, followupSummary } = computeExperimentPeriodsFromRecords(
        records,
        target.startDate,
        target.endDate,
        target.durationDays,
        target.metrics,
      );

      const enriched: ExperimentRecord = {
        ...target,
        baselineSummary,
        followupSummary,
      };

      const res = await api.analyzeExperimentPayload(enriched);
      const analyzed = res.experiment;

      const current = await loadUserLocalDataset(user.id);
      const nextExperiments = current.experiments.map((e) => (e.id === id ? analyzed : e));
      await saveUserLocalDataset({
        userId: user.id,
        records: current.records,
        importHistory: current.importHistory,
        experiments: nextExperiments,
        updatedAt: new Date().toISOString(),
      });
      setExperiments(nextExperiments);
      return analyzed;
    },
    [user?.id, experiments, records],
  );

  const clearLocalData = useCallback(async () => {
    if (!user?.id) return;
    await clearUserLocalDataset(user.id);
    setRecords([]);
    setImportHistory([]);
    setExperiments([]);
  }, [user?.id]);

  const refreshData = useCallback(async () => {
    if (!user?.id) return;
    await loadAllForUser(user.id);
  }, [user?.id, loadAllForUser]);

  const zipRecords = useMemo(
    () => records.filter((r) => isZipImportedProvenance(r.provenance)),
    [records],
  );
  const summaries = useMemo(() => buildMetricSummariesFromRecords(records), [records]);
  const zipSummaries = useMemo(() => buildMetricSummariesFromRecords(zipRecords), [zipRecords]);
  const devices = useMemo(
    () => deriveDevicesFromRecords(records, importHistory),
    [records, importHistory],
  );
  const dateRange = useMemo(() => {
    if (records.length === 0) return { start: null, end: null };
    const sorted = records.map((r) => r.recordedAt).sort();
    return { start: sorted[0] || null, end: sorted[sorted.length - 1] || null };
  }, [records]);

  return (
    <HealthDataContext.Provider
      value={{
        loading,
        records,
        zipRecords,
        summaries,
        zipSummaries,
        devices,
        importHistory,
        experiments,
        dateRange,
        addImportedBatch,
        addSensorRecords,
        createExperimentLocal,
        updateExperimentLocal,
        analyzeExperimentLocal,
        clearLocalData,
        refreshData,
      }}
    >
      {children}
    </HealthDataContext.Provider>
  );
}

export function useHealthData() {
  const ctx = useContext(HealthDataContext);
  if (!ctx) throw new Error('useHealthData must be used inside HealthDataProvider');
  return ctx;
}
