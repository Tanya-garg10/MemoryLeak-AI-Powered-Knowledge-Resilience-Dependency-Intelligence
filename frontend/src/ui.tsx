import { Component, createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { LEVEL_STYLE } from "./api";

export function Card({ title, subtitle, right, children, className = "", pad = true }: {
  title?: ReactNode; subtitle?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; pad?: boolean;
}) {
  return (
    <section className={`panel rise ${pad ? "p-5" : ""} ${className}`}>
      {(title || right) && (
        <header className={`flex items-start justify-between gap-3 ${pad ? "mb-4" : "p-5 pb-3"}`}>
          <div>
            <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function LevelBadge({ level }: { level: string }) {
  return <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${LEVEL_STYLE[level] ?? ""}`}>{level}</span>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`rounded-lg bg-white/[0.06] animate-pulse ${className}`} />;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid gap-3 py-6" role="status" aria-label={label}>
      <Skeleton className="h-20" />
      <div className="grid grid-cols-3 gap-3"><Skeleton className="h-32" /><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
      <div className="text-xs text-slate-500 text-center">{label}...</div>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="panel border-red-500/30 p-4 flex items-start gap-3 text-sm" role="alert">
      <AlertTriangle className="text-warn-400 shrink-0 mt-0.5" size={18} />
      <div className="flex-1">
        <div className="text-slate-100 font-medium">Something went wrong</div>
        <div className="text-slate-400 break-words">{message}</div>
      </div>
      {onRetry && <button className="btn-ghost" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function Empty({ title, hint, icon }: { title: string; hint?: string; icon?: ReactNode }) {
  return (
    <div className="text-center py-10 text-slate-400 text-sm">
      {icon && <div className="mx-auto mb-3 w-10 h-10 rounded-xl bg-white/5 grid place-items-center text-slate-400">{icon}</div>}
      <div className="text-slate-200 font-medium">{title}</div>
      {hint && <div className="mt-1">{hint}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, right, eyebrow }: { title: string; subtitle?: string; right?: ReactNode; eyebrow?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div>
        {eyebrow && <div className="label text-cyan-400/80 mb-1">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold text-white tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-slate-400 mt-1.5 max-w-3xl leading-relaxed">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function Disclaimer({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2 text-xs text-slate-500 mt-6">
      <Info size={14} className="mt-0.5 shrink-0" /> <span>{text}</span>
    </div>
  );
}

export function Bar({ value, max = 1, color = "#22d3ee", h = "h-1.5" }: { value: number; max?: number; color?: string; h?: string }) {
  return (
    <div className={`${h} rounded-full bg-white/10 overflow-hidden`} role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} />
    </div>
  );
}

/** Circular gauge. `value` is 0..100. */
export function Ring({ value, size = 132, stroke = 11, color = "#22d3ee", label, sub }: {
  value: number; size?: number; stroke?: number; color?: string; label?: ReactNode; sub?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const [v, setV] = useState(0);
  useEffect(() => { const t = setTimeout(() => setV(value), 60); return () => clearTimeout(t); }, [value]);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * Math.min(100, v)) / 100}
          style={{ transition: "stroke-dashoffset 1s cubic-bezier(.2,.7,.2,1)", filter: `drop-shadow(0 0 6px ${color}66)` }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="text-3xl font-semibold text-white leading-none">{label ?? Math.round(value)}</div>
          {sub && <div className="text-[10px] text-slate-500 mt-1 uppercase tracking-wider">{sub}</div>}
        </div>
      </div>
    </div>
  );
}

export function CountUp({ value, duration = 700 }: { value: number; duration?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{n}</>;
}

const AVATAR_COLORS = ["#22d3ee", "#a78bfa", "#34d399", "#f472b6", "#fbbf24", "#60a5fa", "#fb923c", "#818cf8"];
export function Avatar({ name, size = 36, ring }: { name: string; size?: number; ring?: string }) {
  const initials = name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const color = AVATAR_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length];
  return (
    <div className="rounded-full grid place-items-center font-semibold shrink-0 text-ink-950"
      style={{ width: size, height: size, fontSize: size * 0.36, background: color, boxShadow: ring ? `0 0 0 2px #0c1426, 0 0 0 4px ${ring}` : undefined }}>
      {initials}
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (this.state.error) {
      return (
        <div className="max-w-xl mx-auto mt-16">
          <ErrorBox message={`This page hit an unexpected error: ${this.state.error.message}`} onRetry={() => this.setState({ error: null })} />
        </div>
      );
    }
    return this.props.children;
  }
}

type Toast = { id: number; msg: string; kind: "ok" | "err" };
const ToastCtx = createContext<(msg: string, kind?: "ok" | "err") => void>(() => { });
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
      <div className="fixed bottom-4 right-4 z-50 space-y-2 w-80 max-w-[calc(100vw-2rem)]" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="panel px-3 py-2.5 text-sm flex items-start gap-2 rise shadow-xl shadow-black/40">
            {t.kind === "ok" ? <CheckCircle2 size={16} className="text-cyan-400 mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="text-warn-400 mt-0.5 shrink-0" />}
            <span className="flex-1">{t.msg}</span>
            <button onClick={() => setItems((s) => s.filter((x) => x.id !== t.id))} aria-label="Dismiss"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
