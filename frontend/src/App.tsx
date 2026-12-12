import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Activity, Bot, ChevronRight, Database, FlaskConical, LayoutDashboard, Menu, Network, Search, Settings as Cog, ShieldAlert, Wrench, X } from "lucide-react";
import { ErrorBoundary, ToastProvider } from "./ui";
import { api, TYPE_COLOR, useApi } from "./api";
import { TypeIcon } from "./typeMeta";
import Overview from "./pages/Overview";
import GraphExplorer from "./pages/GraphExplorer";
import Risk from "./pages/Risk";
import Simulator from "./pages/Simulator";
import Recovery from "./pages/Recovery";
import Assistant from "./pages/Assistant";
import DataSources from "./pages/DataSources";
import SettingsPage from "./pages/Settings";

export type PageId = "overview" | "graph" | "risk" | "sim" | "recovery" | "assistant" | "sources" | "settings";
type NavItem = { id: PageId; label: string; icon: LucideIcon };
const GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Analyze", items: [
      { id: "overview", label: "Overview", icon: LayoutDashboard },
      { id: "graph", label: "Knowledge Graph", icon: Network },
      { id: "risk", label: "Risk Intelligence", icon: ShieldAlert },
    ]
  },
  {
    title: "Act", items: [
      { id: "sim", label: "Loss Simulator", icon: FlaskConical },
      { id: "recovery", label: "Recovery Planner", icon: Wrench },
      { id: "assistant", label: "AI Assistant", icon: Bot },
    ]
  },
  {
    title: "Manage", items: [
      { id: "sources", label: "Data Sources", icon: Database },
      { id: "settings", label: "Settings", icon: Cog },
    ]
  },
];
const ALL: NavItem[] = GROUPS.flatMap((g) => g.items);
export type Nav = (page: PageId, params?: Record<string, string>) => void;

function parseHash(): { page: PageId; params: Record<string, string> } {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [p, qs] = raw.split("?");
  const page = (ALL.find((n) => n.id === p)?.id ?? "overview") as PageId;
  return { page, params: Object.fromEntries(new URLSearchParams(qs ?? "")) };
}

function GlobalSearch({ go }: { go: Nav }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) { setItems([]); return; }
    const t = setTimeout(() => {
      api(`/api/entities?q=${encodeURIComponent(q.trim())}&limit=8`).then((r) => { setItems(r.items); setOpen(true); }).catch(() => setItems([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const reset = () => { setQ(""); setOpen(false); };
    window.addEventListener("hashchange", reset);
    return () => window.removeEventListener("hashchange", reset);
  }, []);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search size={15} className="absolute left-3 top-2.5 text-slate-500" />
      <input className="input !pl-9 !bg-ink-900/80" placeholder="Search people, systems, knowledge..." aria-label="Global search"
        value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => items.length && setOpen(true)} />
      {open && items.length > 0 && (
        <ul className="absolute z-30 mt-2 w-full panel p-1 shadow-2xl shadow-black/50 max-h-80 overflow-y-auto">
          {items.map((i) => (
            <li key={i.id}>
              <button className="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-white/5 text-left"
                onClick={() => { go("graph", { center: i.id }); setOpen(false); setQ(""); }}>
                <span style={{ color: TYPE_COLOR[i.label] }}><TypeIcon type={i.label} /></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-slate-100 truncate">{i.name}</span>
                  <span className="block text-[11px] text-slate-500">{i.label}</span>
                </span>
                <ChevronRight size={14} className="text-slate-600" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState(parseHash);
  const [open, setOpen] = useState(false);
  const health = useApi<any>("/api/health");

  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const go: Nav = (page, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    window.location.hash = `/${page}${qs ? `?${qs}` : ""}`;
    setOpen(false);
    window.scrollTo(0, 0);
  };
  const { page, params } = route;
  const key = `${page}?${JSON.stringify(params)}`;
  const current = ALL.find((n) => n.id === page)!;

  return (
    <ToastProvider>
      <div className="h-full flex app-bg">
        <aside className={`${open ? "flex" : "hidden"} md:flex fixed md:static inset-y-0 left-0 z-40 w-64 shrink-0 flex-col border-r border-white/[0.07] bg-ink-900 p-4`}>
          <div className="flex items-center justify-between mb-7">
            <button className="flex items-center gap-3" onClick={() => go("overview")} aria-label="MemoryLeak home">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400/25 to-violet-500/20 border border-cyan-400/40 grid place-items-center">
                <Activity size={18} className="text-cyan-300" />
              </div>
              <div className="text-left">
                <div className="font-semibold text-white leading-none text-[15px]">Memory<span className="gradient-text">Leak</span></div>
                <div className="text-[10px] text-slate-500 mt-1">Knowledge resilience</div>
              </div>
            </button>
            <button className="md:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X size={18} /></button>
          </div>

          <nav className="flex-1 space-y-5 overflow-y-auto" aria-label="Main">
            {GROUPS.map((g) => (
              <div key={g.title}>
                <div className="label px-3 mb-1.5">{g.title}</div>
                <div className="space-y-0.5">
                  {g.items.map((n) => {
                    const active = page === n.id;
                    return (
                      <button key={n.id} onClick={() => go(n.id)} aria-current={active ? "page" : undefined}
                        className={`relative w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition ${active ? "bg-cyan-400/10 text-cyan-200" : "text-slate-400 hover:bg-white/5 hover:text-slate-200"}`}>
                        {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-cyan-400" />}
                        <n.icon size={16} /> {n.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="panel p-3 text-[11px] text-slate-400 leading-relaxed">
            {health.data ? (
              <>
                <div className="flex items-center gap-2 text-slate-200 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" /> Relate {health.data.relate_version}
                </div>
                <div className="mt-1">{health.data.mode} store · {health.data.counts.nodes} nodes · {health.data.counts.relationships} rels</div>
              </>
            ) : health.error ? (
              <div className="flex items-center gap-2 text-warn-400"><span className="w-2 h-2 rounded-full bg-warn-400 pulse-warn" /> Backend offline</div>
            ) : "Connecting..."}
          </div>
        </aside>
        {open && <div className="fixed inset-0 bg-black/60 z-30 md:hidden" onClick={() => setOpen(false)} />}

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="flex items-center gap-3 px-4 md:px-6 h-14 border-b border-white/[0.07] bg-ink-950/70 shrink-0">
            <button className="md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
            <div className="hidden lg:flex items-center gap-2 text-sm text-slate-500 mr-2">
              <span>MemoryLeak</span><ChevronRight size={14} /><span className="text-slate-200">{current.label}</span>
            </div>
            <GlobalSearch go={go} />
            <div className="ml-auto hidden sm:flex items-center gap-2">
              <span className="chip border-warn-500/30 text-warn-400" title="All records are fictional">Synthetic demo data</span>
            </div>
          </header>
          <main className="flex-1 overflow-y-auto p-4 md:p-8">
            <div className="max-w-[1400px] mx-auto">
              <ErrorBoundary resetKey={key}>
                <div key={key} className="fade-in">
                  {page === "overview" && <Overview go={go} />}
                  {page === "graph" && <GraphExplorer params={params} go={go} />}
                  {page === "risk" && <Risk go={go} params={params} />}
                  {page === "sim" && <Simulator params={params} go={go} />}
                  {page === "recovery" && <Recovery params={params} />}
                  {page === "assistant" && <Assistant go={go} />}
                  {page === "sources" && <DataSources go={go} />}
                  {page === "settings" && <SettingsPage />}
                </div>
              </ErrorBoundary>
            </div>
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
