import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { LEVEL_COLOR, useApi } from "../api";
import { Bar, Card, Disclaimer, Empty, ErrorBox, LevelBadge, PageHeader, Spinner } from "../ui";
import type { Nav } from "../App";

export default function Risk({ go }: { go: Nav }) {
  const [level, setLevel] = useState("");
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { data, loading, error, reload } = useApi<any>(`/api/risks?${level ? `level=${level}&` : ""}${type ? `type=${type}` : ""}`);

  const items = (data?.items ?? []).filter((r: any) => r.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader title="Risk Intelligence"
        subtitle="Single points of knowledge failure, scored by a transparent rule set. Expand a row to see exactly which factors produced the score." />
      <div className="glass p-3 flex flex-wrap gap-3 mb-4">
        <input className="input !w-56" placeholder="Filter by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter by name" />
        <select className="input !w-40" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Risk level">
          <option value="">All levels</option>
          {["Critical", "High", "Medium", "Low"].map((l) => <option key={l}>{l}</option>)}
        </select>
        <select className="input !w-44" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
          <option value="">All types</option>
          {["KnowledgeAsset", "System", "Process"].map((l) => <option key={l}>{l}</option>)}
        </select>
        {data && <div className="text-xs text-slate-500 self-center">Method: {data.method}</div>}
      </div>

      {loading && !data && <Spinner />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && items.length === 0 && <Card><Empty title="No items match these filters" /></Card>}
      <div className="space-y-2">
        {items.map((r: any) => {
          const isOpen = open === r.id;
          return (
            <div key={r.id} className="glass overflow-hidden">
              <button className="w-full flex items-center gap-3 p-3 text-left hover:bg-white/5" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen}>
                {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-slate-100">{r.name}</div>
                  <div className="text-xs text-slate-500">
                    {r.type} · {r.holder_count === 0 ? "no verified holder" : r.holders.map((h: any) => h.pname).join(", ")} · docs {Math.round(r.doc_coverage * 100)}%
                  </div>
                </div>
                {r.single_point_of_failure && <span className="text-[11px] text-warn-400 border border-warn-500/30 rounded px-1.5 py-0.5" title="At most one verified knowledge holder">single point</span>}
                <div className="w-20 hidden sm:block"><Bar value={r.score} max={83} color={LEVEL_COLOR[r.level]} /></div>
                <span className="text-xs tabular-nums text-slate-400 w-6 text-right">{r.score}</span>
                <LevelBadge level={r.level} />
              </button>
              {isOpen && (
                <div className="border-t border-white/10 p-4 grid md:grid-cols-2 gap-5 text-sm fade-in">
                  <div className="space-y-3">
                    <div className="label">Contributing factors</div>
                    {r.factors.map((f: any) => (
                      <div key={f.key}>
                        <div className="flex justify-between"><span className="text-slate-200">{f.label}</span><span className="text-slate-400">{f.points} / {f.max_points}</span></div>
                        <Bar value={f.points} max={f.max_points} color={LEVEL_COLOR[r.level]} />
                        <div className="text-xs text-slate-500 mt-1">{f.detail}</div>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-3">
                    <div>
                      <div className="label mb-1">Verified holders</div>
                      {r.holders.length ? r.holders.map((h: any) => (
                        <div key={h.pid} className="text-slate-200">{h.pname} <span className="text-xs text-slate-500">{h.rel}</span></div>
                      )) : <div className="text-warn-400">None</div>}
                      {r.unverified_holders.map((h: any) => (
                        <div key={h.pid} className="text-slate-400">{h.pname} <span className="text-xs text-warn-400">unverified {h.rel} (not counted)</span></div>
                      ))}
                    </div>
                    <div>
                      <div className="label mb-1">Documentation</div>
                      {r.documents.length ? r.documents.map((d: any) => (
                        <div key={d.id} className="text-slate-200">{d.name} <span className="text-xs text-slate-500">{Math.round(d.completeness * 100)}% complete</span></div>
                      )) : <div className="text-warn-400">No linked documents</div>}
                    </div>
                    <div>
                      <div className="label mb-1">Dependents ({r.dependents.length})</div>
                      <div className="text-slate-300 text-xs">{r.dependents.slice(0, 8).map((d: any) => d.name).join(", ") || "None"}</div>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button className="btn-ghost !py-1" onClick={() => go("graph", { center: r.id })}>View in graph</button>
                      <button className="btn-ghost !py-1" onClick={() => go("recovery")}>Recovery plan</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {data && <Disclaimer text={data.disclaimer} />}
    </div>
  );
}
