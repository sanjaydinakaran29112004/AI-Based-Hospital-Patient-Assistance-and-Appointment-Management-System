import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { AlertCircle, CheckCircle2, Info, Inbox, X } from 'lucide-react';
import { RootState, removeToast } from '../store/store';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);
  return reduced;
}

function parseMetricValue(val: unknown): { prefix: string; num: number; decimals: number; hasCommas: boolean; suffix: string } | null {
  if (typeof val === 'number' && Number.isFinite(val)) {
    const decimals = Number.isInteger(val) ? 0 : 1;
    return { prefix: '', num: val, decimals, hasCommas: false, suffix: '' };
  }
  if (typeof val === 'string') {
    const match = val.match(/^([^\d.-]*)(\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (!match) return null;
    const [, prefix, numStr, suffix] = match;
    const numeric = Number(numStr.replace(/,/g, ''));
    if (!Number.isFinite(numeric)) return null;
    const dotIdx = numStr.indexOf('.');
    const decimals = dotIdx >= 0 ? numStr.length - dotIdx - 1 : 0;
    return { prefix, num: numeric, decimals, hasCommas: numStr.includes(','), suffix };
  }
  return null;
}

function useAnimatedMetric(rawValue: unknown): string | number {
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState<string | number>(() => (rawValue as string | number) ?? '');
  const prevNumRef = useRef<number>(0);

  useEffect(() => {
    const parsed = parseMetricValue(rawValue);
    if (!parsed || reduced) {
      setDisplay((rawValue as string | number) ?? '');
      prevNumRef.current = parsed ? parsed.num : 0;
      return;
    }

    const startVal = prevNumRef.current;
    const targetVal = parsed.num;
    if (startVal === targetVal) {
      setDisplay(rawValue as string | number);
      return;
    }

    const duration = 560;
    const startTime = performance.now();
    let frameId = 0;

    const format = (n: number) => {
      const fixed = n.toFixed(parsed.decimals);
      if (!parsed.hasCommas) return `${parsed.prefix}${fixed}${parsed.suffix}`;
      const [intPart, fracPart] = fixed.split('.');
      const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return `${parsed.prefix}${fracPart !== undefined ? `${withCommas}.${fracPart}` : withCommas}${parsed.suffix}`;
    };

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = startVal + (targetVal - startVal) * eased;
      setDisplay(format(current));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        prevNumRef.current = targetVal;
        setDisplay(typeof rawValue === 'number' ? rawValue : format(targetVal));
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [rawValue, reduced]);

  return display;
}

const STATUS_MAP: Record<string, string> = {
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Confirmed: 'bg-sky-50 text-sky-700 border-sky-200',
  'Checked In': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Waiting: 'bg-purple-50 text-purple-700 border-purple-200',
  'In Progress': 'bg-cyan-50 text-cyan-700 border-cyan-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
  'No Show': 'bg-slate-100 text-slate-600 border-slate-300',
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Issued: 'bg-amber-50 text-amber-700 border-amber-200',
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  Open: 'bg-sky-50 text-sky-700 border-sky-200',
  Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_MAP[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`mc-glass-pill inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      {status}
    </span>
  );
}

export function SkeletonLoader({ rows = 4 }: { rows?: number }) {
  return (
    <div className="mc-glass-panel rounded-xl border p-6 space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-4 mc-shimmer rounded w-full" style={{ width: i === rows - 1 ? '72%' : '100%' }} />
      ))}
    </div>
  );
}

export function EmptyState({ title = 'No records found', description = 'Nothing to display right now.', action }: any) {
  return (
    <div className="mc-glass-panel mc-card-enter rounded-xl border p-10 text-center">
      <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
        <Inbox className="w-6 h-6" />
      </div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', variant = 'primary', onConfirm, onCancel, children }: any) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;
  const btnCls = variant === 'danger' ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-[#0F766E] hover:bg-[#115E59] text-white';
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center mc-glass-backdrop mc-modal-backdrop p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel?.();
      }}
    >
      <div className="mc-glass-modal mc-modal-enter rounded-xl border max-w-md w-full p-6">
        <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
        <p className="mt-2 text-sm text-slate-600">{message}</p>
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-6 flex justify-end gap-3">
          <button onClick={onCancel} className="px-4 py-2 text-sm font-medium bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700">
            Cancel
          </button>
          <button onClick={onConfirm} className={`px-4 py-2 text-sm font-medium rounded-lg ${btnCls}`}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function MetricCard({ label, value, icon: Icon, accent = 'text-[#0F766E] bg-teal-50' }: any) {
  const animatedValue = useAnimatedMetric(value);
  return (
    <div className="group mc-glass-surface mc-glass-surface-hover mc-card-enter rounded-2xl border p-5 flex items-center gap-4">
      <div className={`w-11 h-11 rounded-xl border border-white/80 shadow-xs backdrop-blur-sm flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${accent}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-600 truncate">{label}</p>
        <p className="text-2xl font-bold text-slate-900 mt-0.5 tabular-nums">{animatedValue}</p>
      </div>
    </div>
  );
}

export function ToastContainer() {
  const dispatch = useDispatch();
  const toasts = useSelector((s: RootState) => s.ui.toasts);

  useEffect(() => {
    if (!toasts.length) return;
    const timers = toasts.map((t) => setTimeout(() => dispatch(removeToast(t.id)), 4000));
    return () => timers.forEach(clearTimeout);
  }, [toasts, dispatch]);

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
      {toasts.map((t) => {
        const barColor =
          t.type === 'success' ? 'bg-emerald-500' : t.type === 'error' ? 'bg-rose-500' : 'bg-sky-500';
        return (
          <div
            key={t.id}
            className={`relative overflow-hidden mc-glass-modal mc-toast-enter flex items-center gap-3 px-4 py-3 rounded-lg border text-sm font-medium ${
              t.type === 'success' ? 'border-emerald-200 text-emerald-800' : t.type === 'error' ? 'border-rose-200 text-rose-800' : 'border-sky-200 text-sky-800'
            }`}
          >
            {t.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />}
            {t.type === 'error' && <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />}
            {t.type === 'info' && <Info className="w-5 h-5 text-sky-600 shrink-0" />}
            <span className="flex-1">{t.message}</span>
            <button onClick={() => dispatch(removeToast(t.id))} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
            <div className={`absolute bottom-0 left-0 right-0 h-0.5 opacity-60 mc-toast-progress ${barColor}`} />
          </div>
        );
      })}
    </div>
  );
}
