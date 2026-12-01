import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { api } from '../services/api';
import { EmptyState } from '../components/common/EmptyState';

export function NotificationsPage() {
  const [items, setItems] = useState<Array<{ id: string; title: string; message: string; created_at: string }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.getNotifications();
        setItems(res.notifications);
      } catch {
        setItems([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return <div className="h-40 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />;
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={Bell}
        title="No notifications"
        description="System alerts, import confirmations, and experiment milestones will appear here when recorded."
      />
    );
  }

  return (
    <div className="space-y-3">
      {items.map((n) => (
        <div
          key={n.id}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</h3>
            <span className="font-mono text-xs text-slate-400">
              {new Date(n.created_at).toLocaleString()}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
        </div>
      ))}
    </div>
  );
}
