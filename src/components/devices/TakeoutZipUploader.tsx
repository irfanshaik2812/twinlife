import React, { useState } from 'react';
import { Upload, FileArchive, CheckCircle2, AlertCircle, Loader2, Info } from 'lucide-react';
import { api } from '../../services/api';
import { useHealthData } from '../../contexts/HealthDataContext';
import type { ImportReport } from '../../types/health';

interface TakeoutZipUploaderProps {
  onImportComplete?: (report: ImportReport) => void;
}

export function TakeoutZipUploader({ onImportComplete }: TakeoutZipUploaderProps) {
  const { addImportedBatch } = useHealthData();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    setError(null);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadTakeoutZip(selectedFile);
      if (!res.records || res.records.length === 0) {
        setError('No valid health measurements were extracted from this archive.');
        return;
      }
      const savedReport = await addImportedBatch(res.report, res.records);
      setReport(savedReport);
      onImportComplete?.(savedReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process ZIP archive.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-cyan-400">
          <FileArchive className="h-6 w-6" />
        </div>
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Upload Smartwatch or Health ZIP Archive
        </h4>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
          Extracts nested folders and parses genuine JSON &amp; CSV health files (Smartwatch CSV/JSON exports, Fastrack-formatted exports, and Google Takeout / Google Fit archives). Duplicate records are skipped automatically.
        </p>

        <div className="mt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
          <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            <Upload className="h-4 w-4" />
            <span>{selectedFile ? selectedFile.name : 'Choose .zip archive'}</span>
            <input
              type="file"
              accept=".zip,application/zip"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          <button
            type="button"
            disabled={!selectedFile || uploading}
            onClick={() => void handleUpload()}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Extracting &amp; Validating...
              </>
            ) : (
              'Import Archive'
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {report && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/25 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <div>
                <h4 className="text-sm font-semibold">Data Imported Successfully — {report.archiveName}</h4>
                <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                  Source: {report.archiveSource || 'Smartwatch ZIP Archive'}
                  {report.detectedFormat ? ` · Format: ${report.detectedFormat.replace(/_/g, ' ')}` : ''}
                </p>
              </div>
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {new Date(report.importedAt).toLocaleString()}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500">Imported</p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {report.importedRecords.toLocaleString()}
              </p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500">Duplicates Skipped</p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {report.duplicateRecords.toLocaleString()}
              </p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500">Files Processed</p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {report.filesProcessed} / {report.filesDiscovered}
              </p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500">Invalid / Empty</p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {report.invalidRecords} / {report.emptyFiles}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 text-xs">
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1.5">Records by Metric</p>
              <div className="space-y-1">
                {Object.entries(report.recordsByMetric).map(([k, v]) => (
                  <div key={k} className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>{k}</span>
                    <span className="font-mono tabular-nums">{v.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1.5">Detected Devices &amp; Range</p>
              <div className="space-y-1 text-slate-600 dark:text-slate-400">
                {Object.entries(report.recordsByDevice).map(([k, v]) => (
                  <div key={k} className="flex justify-between">
                    <span>{k}</span>
                    <span className="font-mono tabular-nums">{v.toLocaleString()}</span>
                  </div>
                ))}
                {report.dateRange.start && (
                  <p className="pt-1 font-mono text-[11px] text-slate-500">
                    Range: {report.dateRange.start.slice(0, 10)} → {report.dateRange.end?.slice(0, 10)}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-blue-200/70 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 px-3 py-2 text-[11px] text-blue-900 dark:text-blue-200">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-cyan-400" />
            <span>
              Your imported dataset is persisted locally in this browser (IndexedDB) across reloads and immediately powers Dashboard, AI Insights, AI Assistant, 3D Digital Twin, Time Travel, and Experiment Lab. Re-upload the ZIP if browser storage is cleared or on another device.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
