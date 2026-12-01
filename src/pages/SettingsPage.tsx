import { useEffect, useState } from 'react';
import {
  Database,
  RefreshCw,
  Sun,
  Moon,
  CheckCircle2,
  XCircle,
  Download,
  FileSpreadsheet,
  FileJson,
  Copy,
  Check,
  AlertCircle,
  Shield,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useHealthData } from '../contexts/HealthDataContext';
import { useTheme } from '../contexts/ThemeContext';
import { api } from '../services/api';
import { exportUserHealthData } from '../services/dataExportService';
import type { SchemaInspectionResult } from '../types/health';

export function SettingsPage() {
  const { user, configStatus, refreshConfig } = useAuth();
  const { records } = useHealthData();
  const { theme, setTheme } = useTheme();
  const [inspection, setInspection] = useState<SchemaInspectionResult | null>(null);
  const [inspecting, setInspecting] = useState(false);

  // Data Export state
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);
  const [exportMetric, setExportMetric] = useState('all');
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const runInspection = async (refresh = false) => {
    setInspecting(true);
    try {
      await refreshConfig();
      const res = await api.inspectDatabase(refresh);
      setInspection(res);
    } catch (err) {
      setInspection({
        connected: false,
        tablesDiscovered: [],
        mappings: {},
        userRecordCounts: {},
        recommendedAdditiveSql: [],
        error: err instanceof Error ? err.message : 'Unable to inspect database.',
      });
    } finally {
      setInspecting(false);
    }
  };

  const handleExport = async (format: 'csv' | 'json') => {
    setExportingFormat(format);
    setExportError(null);
    setExportNotice(null);
    try {
      await exportUserHealthData(user?.id, user?.email, format, exportMetric);
      setExportNotice(
        `Successfully downloaded your health data backup in ${format.toUpperCase()} format.`,
      );
      setTimeout(() => setExportNotice(null), 6000);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export health data.');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleCopySql = () => {
    if (!inspection?.recommendedAdditiveSql) return;
    const fullSql = inspection.recommendedAdditiveSql.join('\n\n');
    void navigator.clipboard.writeText(fullSql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  useEffect(() => {
    if (configStatus?.supabaseAdminConfigured) {
      void runInspection(false);
    }
  }, [configStatus?.supabaseAdminConfigured]);

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Appearance */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Appearance</h2>
        <p className="mt-1 text-xs text-slate-500">Choose between bright clinical light mode or deep navy dark mode.</p>
        <div className="mt-4 flex gap-3">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold ${
              theme === 'light'
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Sun className="h-4 w-4" /> Bright Light
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold ${
              theme === 'dark'
                ? 'border-cyan-500 bg-slate-800 text-cyan-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Moon className="h-4 w-4" /> Deep Navy Dark
          </button>
        </div>
      </div>

      {/* Integration Status */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Backend Integrations &amp; Account
        </h2>
        <p className="text-xs text-slate-500 font-mono">Authenticated User: {user?.email}</p>

        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { label: 'Supabase Client Auth', ok: Boolean(configStatus?.supabaseConfigured), env: 'VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY' },
            { label: 'Supabase Service Role', ok: Boolean(configStatus?.supabaseAdminConfigured), env: 'SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY' },
            { label: 'Gemini AI Engine', ok: Boolean(configStatus?.geminiConfigured), env: 'GEMINI_API_KEY' },
            { label: 'ElevenLabs Voice', ok: Boolean(configStatus?.elevenlabsConfigured), env: 'ELEVENLABS_API_KEY' },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-start gap-3">
              {item.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
              ) : (
                <XCircle className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
              )}
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">{item.label}</p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500">{item.env}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Data Backup & Export Feature */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-cyan-400 ring-1 ring-blue-100 dark:ring-blue-900/50">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Data Backup &amp; Local Export
              </h2>
              <p className="text-xs text-slate-500">
                Download your {records.length.toLocaleString()} processed health records in universal CSV or JSON format for offline backup.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 self-start sm:self-auto rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <Shield className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            <span>Zero Lock-in Data Portability</span>
          </div>
        </div>

        {exportNotice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{exportNotice}</span>
          </div>
        )}

        {exportError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{exportError}</span>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-12 items-end pt-1">
          <div className="sm:col-span-5 space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Filter by Metric
            </label>
            <select
              value={exportMetric}
              onChange={(e) => setExportMetric(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Available Metrics (Complete Archive)</option>
              <option value="heart_rate">Heart Rate (bpm)</option>
              <option value="spo2">Blood Oxygen SpO2 (%)</option>
              <option value="steps">Step Counts</option>
              <option value="sleep">Sleep Durations &amp; Cycles</option>
              <option value="calories">Calories Expended (kcal)</option>
              <option value="distance">Distance Traveled (m)</option>
              <option value="active_minutes">Move / Active Minutes</option>
            </select>
          </div>

          <div className="sm:col-span-7 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void handleExport('csv')}
              disabled={exportingFormat !== null}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-700/80 active:scale-[0.99] transition-all disabled:opacity-50"
            >
              {exportingFormat === 'csv' ? (
                <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
              ) : (
                <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>{exportingFormat === 'csv' ? 'Generating CSV...' : 'Download CSV (.csv)'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExport('json')}
              disabled={exportingFormat !== null}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-700/80 active:scale-[0.99] transition-all disabled:opacity-50"
            >
              {exportingFormat === 'json' ? (
                <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
              ) : (
                <FileJson className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
              )}
              <span>{exportingFormat === 'json' ? 'Generating JSON...' : 'Download JSON (.json)'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Existing Supabase Schema Inspector (Non-Destructive) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-blue-600 dark:text-cyan-400" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Existing Supabase Schema Inspector
              </h2>
              <p className="text-xs text-slate-500">
                Read-only verification of preserved tables, column mappings, and record counts.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void runInspection(true)}
            disabled={inspecting}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${inspecting ? 'animate-spin' : ''}`} />
            <span>Re-Inspect</span>
          </button>
        </div>

        {inspection?.error && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
            {inspection.error}
          </div>
        )}

        {inspection && inspection.connected && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              {Object.entries(inspection.userRecordCounts).map(([k, v]) => (
                <div key={k} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-[11px] text-slate-500 font-mono">{k}</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                    {v.toLocaleString()}
                  </p>
                </div>
              ))}
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
                Discovered Tables ({inspection.tablesDiscovered.length})
              </p>
              <div className="space-y-2">
                {inspection.tablesDiscovered.map((t) => (
                  <div key={t.name} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">{t.name}</span>
                      <span className="font-mono text-[11px] text-blue-600 dark:text-cyan-400">
                        {t.mappedRole ? `Mapped → ${t.mappedRole}` : 'Preserved'}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      Columns: {t.columns.join(', ')}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {inspection.recommendedAdditiveSql.length > 0 && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Optional Additive SQL Reference (Not required for Smartwatch ZIP Imports)
                  </p>
                  <button
                    type="button"
                    onClick={handleCopySql}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100 transition-colors"
                  >
                    {copiedSql ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedSql ? 'Copied to Clipboard!' : 'Copy SQL Script'}</span>
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-[11px] text-slate-200 leading-relaxed max-h-96">
                  {inspection.recommendedAdditiveSql.join('\n\n')}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
