import { useMemo, useState } from "react";
import { ChevronDown, FileText, Network, Search, Wrench, X } from "lucide-react";
import { LEVEL_COLOR, useApi } from "../api";
import { TypeIcon, typeLabel } from "../typeMeta";
import { Bar, Card, Disclaimer, Empty, ErrorBox, LevelBadge, PageHeader, Spinner } from "../ui";
import type { Nav } from "../App";

const LEVELS = ["Critical", "High", "Medium", "Low"];
const HOLDER_ROWS = [0, 1, 2, 3];

export default function Risk({ go, params }: { go: Nav; params: Record<string, string> }) {
  const [level, setLevel] = useState(params.level ?? "");
  const [type, setType] = useState(params.type ?? "");
  const [q, setQ] = useState("");
  const [cell, setCell] = useState<{ h: number; c: number } | null>(null);
  const [open, setOpen] = useState<string | null>(params.open ?? null);
  const { data, loading, error, reload } = useApi<any>("/api/risks");

  const all: any[] = data?.items ?? [];
  const matrix = useMemo(() => {
    const m: Record<string, number> = {};
    all.forEach((r) => { const k = `${Math.min(r.holder_count, 3)}-${r.criticality}`; m[k] = (m[k] ?? 0) + 1; });
    return m;
  }, [all]);
  const counts = useMemo(() => Object.fromEntries(LEVELS.map((l) => [l, all.filter((r) => r.level === l).length])), [all]);

  const items = all.filter((r) =>
    (!level || r.level === level) && (!type || r.type === type) && r.name.toLowerCase().includes(q.toLowerCase()) &&
    (!cell || (Math.min(r.holder_count, 3) === cell.h && r.criticality === cell.c)));
  const maxCell = Math.max(1, ...Object.values(matrix));
  const filtered = !!(level || type || q || cell);

  return (
    <div>
      <PageHeader eyebrow="Explainable, rule-based" title="Risk intelligence"
        subtitle="Single points of knowledge failure, scored by a transparent rule set. Open a row to see exactly which factors produced its score." />

      {loading && !data && <Spinner />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {data && (
        <>
          <div className="grid lg:grid-cols-[1fr_auto] gap-5 mb-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 content-start">
              {LEVELS.map((l) => {
                const on = level === l;
                return (
                  <button key={l} onClick={() => setLevel(on ? "" : l)} aria-pressed={on}
                    className={`panel p-4 text-left transition hover:border-white/25 ${on ? "!border-white/40" : ""}`}
                    style={on ? { boxShadow: `0 0 0 1px ${LEVEL_COLOR[l]}66, 0 0 24px -8px ${LEVEL_COLOR[l]}` } : undefined}>
                    <div className="flex items-center gap-2 label"><i className="w-2 h-2 rounded-full" style={{ background: LEVEL_COLOR[l] }} />{l}</div>
                    <div className="text-3xl font-semibold mt-2" style={{ color: LEVEL_COLOR[l] }}>{counts[l]}</div>
                    <div className="text-[11px] text-slate-500 mt-1">{l === "Critical" ? "score ≥ 70" : l === "High" ? "50 to 69" : l === "Medium" ? "30 to 49" : "below 30"}</div>
                  </button>
                );
              })}
              <div className="col-span-2 sm:col-span-4 panel p-4">
                <div className="label mb-2">How the score works</div>
                <div className="grid sm:grid-cols-4 gap-3 text-xs text-slate-400">
                  <div><b className="text-slate-200">Holders</b><br />0 → 40, 1 → 35, 2 → 8, 3+ → 0</div>
                  <div><b className="text-slate-200">Criticality</b><br />1 to 5, × 3</div>
                  <div><b className="text-slate-200">Documentation gap</b><br />(1 − completeness) × 20</div>
                  <div><b className="text-slate-200">Dependents</b><br />up to 4, × 2</div>
                </div>
              </div>
            </div>

            <Card title="Risk matrix" subtitle="Verified holders × criticality. Click a cell to filter.">
              <div className="grid gap-1" style={{ gridTemplateColumns: "56px repeat(5, 40px)" }}>
                <div />
                {[1, 2, 3, 4, 5].map((c) => <div key={c} className="text-[10px] text-slate-500 text-center">crit {c}</div>)}
                {HOLDER_ROWS.map((h) => (
                  <div key={h} className="contents">
                    <div className="text-[10px] text-slate-500 flex items-center">{h === 3 ? "3+ holders" : `${h} holder${h === 1 ? "" : "s"}`}</div>
                    {[1, 2, 3, 4, 5].map((c) => {
                      const n = matrix[`${h}-${c}`] ?? 0;
                      const sel = cell?.h === h && cell?.c === c;
                      const hot = h <= 1 ? "#fb923c" : "#22d3ee";
                      return (
                        <button key={c} disabled={!n} onClick={() => setCell(sel ? null : { h, c })}
                          aria-label={`${n} items with ${h} holders and criticality ${c}`}
                          className={`h-10 rounded-md text-xs font-semibold transition ${sel ? "ring-2 ring-white" : ""} ${n ? "hover:brightness-125" : "cursor-default"}`}
                          style={{ background: n ? `${hot}${Math.round(30 + (n / maxCell) * 190).toString(16).padStart(2, "0")}` : "rgba(255,255,255,.04)", color: n ? "#fff" : "#334155" }}>
                          {n || ""}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="panel p-3 flex flex-wrap gap-3 mb-4 items-center">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-3 text-slate-500" />
              <input className="input !pl-9 !w-60" placeholder="Filter by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter by name" />
            </div>
            <select className="input !w-44" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
              <option value="">All types</option>
              {["KnowledgeAsset", "System", "Process"].map((l) => <option key={l} value={l}>{typeLabel(l)}</option>)}
            </select>
            <span className="text-xs text-slate-500">{items.length} of {all.length} items</span>
            {filtered && <button className="btn-ghost !py-1 !text-xs ml-auto" onClick={() => { setLevel(""); setType(""); setQ(""); setCell(null); }}><X size={12} /> Clear filters</button>}
          </div>

          {items.length === 0 && <Card><Empty title="No items match these filters" hint="Clear a filter to see more." /></Card>}
          <div className="space-y-2">
            {items.map((r: any) => {
              const isOpen = open === r.id;
              return (
                <div key={r.id} className={`panel overflow-hidden transition ${isOpen ? "!border-white/20" : ""}`}>
                  <button className="w-full flex items-center gap-3 p-4 text-left hover:bg-white/[0.03]" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen}>
                    <span className="w-9 h-9 rounded-xl grid place-items-center shrink-0" style={{ background: LEVEL_COLOR[r.level] + "1a", color: LEVEL_COLOR[r.level] }}>
                      <TypeIcon type={r.type} size={16} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-slate-100 font-medium">{r.name}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {typeLabel(r.type)} · {r.holder_count === 0 ? "no verified holder" : r.holders.map((h: any) => h.pname).join(", ")} · docs {Math.round(r.doc_coverage * 100)}%
                      </div>
                    </div>
                    {r.single_point_of_failure && <span className="chip border-warn-500/30 text-warn-400 hidden sm:inline-flex" title="At most one verified knowledge holder">single point</span>}
                    <div className="w-24 hidden md:block"><Bar value={r.score} max={83} color={LEVEL_COLOR[r.level]} /></div>
                    <span className="text-xs tabular-nums text-slate-400 w-6 text-right">{r.score}</span>
                    <LevelBadge level={r.level} />
                    <ChevronDown size={16} className={`text-slate-500 transition ${isOpen ? "rotate-180" : ""}`} />
                  </button>
                  {isOpen && (
                    <div className="border-t border-white/[0.08] p-5 grid md:grid-cols-2 gap-8 text-sm fade-in">
                      <div className="space-y-4">
                        <div className="label">Contributing factors</div>
                        {r.factors.map((f: any) => (
                          <div key={f.key}>
                            <div className="flex justify-between"><span className="text-slate-200">{f.label}</span><span className="text-slate-400 tabular-nums">{f.points} / {f.max_points}</span></div>
                            <div className="mt-1"><Bar value={f.points} max={f.max_points} color={LEVEL_COLOR[r.level]} h="h-2" /></div>
                            <div className="text-xs text-slate-500 mt-1">{f.detail}</div>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-4">
                        <div>
                          <div className="label mb-1.5">Verified holders</div>
                          {r.holders.length ? r.holders.map((h: any) => (
                            <div key={h.pid} className="text-slate-200">{h.pname} <span className="text-xs text-slate-500">{h.rel}</span></div>
                          )) : <div className="text-warn-400">None</div>}
                          {r.unverified_holders.map((h: any) => (
                            <div key={h.pid} className="text-slate-400">{h.pname} <span className="text-xs text-warn-400">unverified {h.rel} (not counted)</span></div>
                          ))}
                        </div>
                        <div>
                          <div className="label mb-1.5">Documentation</div>
                          {r.documents.length ? r.documents.map((d: any) => (
                            <div key={d.id} className="flex items-center gap-2 text-slate-200"><FileText size={13} className="text-slate-500" />{d.name}
                              <span className="text-xs text-slate-500">{Math.round(d.completeness * 100)}%</span></div>
                          )) : <div className="text-warn-400">No linked documents</div>}
                        </div>
                        <div>
                          <div className="label mb-1.5">Dependents ({r.dependents.length})</div>
                          <div className="flex flex-wrap gap-1">
                            {r.dependents.slice(0, 8).map((d: any) => <span key={d.id} className="chip">{d.name}</span>)}
                            {r.dependents.length === 0 && <span className="text-slate-500 text-xs">None</span>}
                          </div>
                        </div>
                        <div className="flex gap-2 pt-1">
                          <button className="btn-ghost !py-1.5 !text-xs" onClick={() => go("graph", { center: r.id })}><Network size={13} /> View in graph</button>
                          <button className="btn-ghost !py-1.5 !text-xs" onClick={() => go("recovery")}><Wrench size={13} /> Recovery plan</button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <Disclaimer text={data.disclaimer} />
        </>
      )}
    </div>
  );
}
