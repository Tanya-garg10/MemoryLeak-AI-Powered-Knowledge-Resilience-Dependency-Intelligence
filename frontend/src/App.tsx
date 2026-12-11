import { useState } from "react";
import { Activity, Bot, Database, FlaskConical, LayoutDashboard, Menu, Network, Settings as Cog, ShieldAlert, Wrench } from "lucide-react";
import { ToastProvider } from "./ui";
import { useApi } from "./api";
import Overview from "./pages/Overview";
import GraphExplorer from "./pages/GraphExplorer";
import Risk from "./pages/Risk";
import Simulator from "./pages/Simulator";
import Recovery from "./pages/Recovery";
import Assistant from "./pages/Assistant";
import DataSources from "./pages/DataSources";
import SettingsPage from "./pages/Settings";

const NAV = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "graph", label: "Knowledge Graph", icon: Network },
  { id: "risk", label: "Risk Intelligence", icon: ShieldAlert },
  { id: "sim", label: "Loss Simulator", icon: FlaskConical },
  { id: "recovery", label: "Recovery Planner", icon: Wrench },
  { id: "assistant", label: "AI Assistant", icon: Bot },
  { id: "sources", label: "Data Sources", icon: Database },
  { id: "settings", label: "Settings", icon: Cog },
] as const;
type PageId = (typeof NAV)[number]["id"];

export type Nav = (page: PageId, params?: Record<string, string>) => void;

export default function App() {
  const [page, setPage] = useState<PageId>("overview");
  const [params, setParams] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const health = useApi<any>("/api/health");

  const go: Nav = (p, prm = {}) => {
    setPage(p);
    setParams(prm);
    setOpen(false);
  };

  return (
    <ToastProvider>
      <div className="h-full flex">
        <aside className={`${open ? "flex" : "hidden"} md:flex fixed md:static inset-y-0 left-0 z-40 w-60 shrink-0 flex-col border-r border-white/10 bg-ink-900/95 backdrop-blur p-4`}>
          <div className="flex items-center gap-2 mb-6">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-400/40 grid place-items-center shadow-glow">
              <Activity size={16} className="text-cyan-400" />
            </div>
            <div>
              <div className="font-semibold text-white leading-none">MemoryLeak</div>
              <div className="text-[10px] text-slate-500 mt-1">Knowledge resilience</div>
            </div>
          </div>
          <nav className="space-y-1 flex-1">
            {NAV.map((n) => (
              <button
                key={n.id}
                onClick={() => go(n.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition ${
                  page === n.id ? "bg-cyan-500/10 text-cyan-300 border border-cyan-500/25" : "text-slate-400 hover:bg-white/5 border border-transparent"
                }`}
              >
                <n.icon size={16} /> {n.label}
              </button>
            ))}
          </nav>
          <div className="text-[11px] text-slate-500 border-t border-white/10 pt-3 leading-relaxed">
            {health.data ? (
              <>
                <span className="text-cyan-400">●</span> Relate {health.data.relate_version} · {health.data.mode}
                <br />
                {health.data.counts.nodes} nodes · {health.data.counts.relationships} rels
              </>
            ) : health.error ? (
              <span className="text-warn-400">● Backend offline</span>
            ) : (
              "Connecting..."
            )}
          </div>
        </aside>
        {open && <div className="fixed inset-0 bg-black/50 z-30 md:hidden" onClick={() => setOpen(false)} />}

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="md:hidden flex items-center gap-3 px-4 py-3 border-b border-white/10">
            <button onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
            <span className="font-semibold">MemoryLeak</span>
          </header>
          <main className="flex-1 overflow-y-auto p-4 md:p-6">
            {page === "overview" && <Overview go={go} />}
            {page === "graph" && <GraphExplorer params={params} />}
            {page === "risk" && <Risk go={go} />}
            {page === "sim" && <Simulator params={params} go={go} />}
            {page === "recovery" && <Recovery params={params} />}
            {page === "assistant" && <Assistant />}
            {page === "sources" && <DataSources go={go} />}
            {page === "settings" && <SettingsPage />}
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
