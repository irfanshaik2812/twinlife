import { AlertTriangle } from 'lucide-react';
import type { ConfigStatus } from '../../types/health';

export function ConfigBanner({ status }: { status: ConfigStatus | null }) {
  if (!status || status.missingVars.length === 0) return null;

  return (
    <div className="mb-6 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="space-y-1">
          <p className="font-medium">Environment configuration required for full backend connectivity</p>
          <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            Configure these variables in <strong>Settings &gt; Secrets</strong> to connect your existing Supabase project, Gemini AI, and ElevenLabs voice:{' '}
            <span className="font-mono font-medium">{status.missingVars.join(', ')}</span>.
          </p>
        </div>
      </div>
    </div>
  );
}
