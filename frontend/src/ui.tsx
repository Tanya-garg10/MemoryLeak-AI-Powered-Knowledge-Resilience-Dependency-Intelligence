import { createContext, ReactNode, useCallback, useContext, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import { LEVEL_STYLE } from "./api";

export function Card({ title, right, children, className = "" }: {
  title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`glass p-4 fade-in ${className}`}>
      {(title || right) && (
        <header className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function LevelBadge({ level }: { level: string }) {
  return <span className={`px-2 py-0.5 rounded-full border text-xs font-medium ${LEVEL_STYLE[level] ?? ""}`}>{level}</span>;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-slate-400 text-sm py-8 justify-center">
      <Loader2 className="animate-spin" size={16} /> {label}...
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="glass border-red-500/30 p-4 flex items-start gap-3 text-sm">
      <AlertTriangle className="text-warn-400 shrink-0" size={18} />
      <div className="flex-1">
        <div className="text-slate-100 font-medium">Something went wrong</div>
        <div className="text-slate-400">{message}</div>
      </div>
      {onRetry && <button className="btn-ghost" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="text-center py-10 text-slate-400 text-sm">
      <div className="text-slate-200 font-medium">{title}</div>
      {hint && <div className="mt-1">{hint}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl font-semibold text-white">{title}</h1>
        {subtitle && <p className="text-sm text-slate-400 mt-1 max-w-3xl">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function Disclaimer({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2 text-xs text-slate-500 mt-4">
      <Info size={14} className="mt-0.5 shrink-0" /> <span>{text}</span>
    </div>
  );
}

export function Bar({ value, max = 1, color = "#22d3ee" }: { value: number; max?: number; color?: string }) {
  return (
    <div className="h-1.5 rounded bg-white/10 overflow-hidden">
      <div className="h-full rounded" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} />
    </div>
  );
}

type Toast = { id: number; msg: string; kind: "ok" | "err" };
const ToastCtx = createContext<(msg: string, kind?: "ok" | "err") => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((msg: string, kind: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, msg, kind }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 w-80" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="glass px-3 py-2 text-sm flex items-start gap-2 fade-in">
            {t.kind === "ok" ? <CheckCircle2 size={16} className="text-cyan-400 mt-0.5" /> : <AlertTriangle size={16} className="text-warn-400 mt-0.5" />}
            <span className="flex-1">{t.msg}</span>
            <button onClick={() => setItems((s) => s.filter((x) => x.id !== t.id))} aria-label="Dismiss"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
