import { useState } from "react";
import { useApi } from "../api";
import { Card, Disclaimer, Empty, ErrorBox, LevelBadge, PageHeader, Spinner } from "../ui";

const KIND: Record<string, string> = {
  assign_owner: "Assign owner", add_backup: "Add backup", document: "Document", handover: "Handover", verify: "Verify",
};
const PRI: Record<string, string> = {
  P1: "text-red-300 border-red-500/30", P2: "text-orange-300 border-orange-500/30",
  P3: "text-amber-200 border-amber-400/25", P4: "text-cyan-300 border-cyan-500/25",
};

export default function Recovery({ params }: { params: Record<string, string> }) {
  const [person, setPerson] = useState(params.person ?? "");
  const [level, setLevel] = useState("Medium");
  const people = useApi<any>("/api/entities?types=Person");
  const plan = useApi<any>(`/api/recovery-plan?${person ? `person_id=${person}` : `min_level=${level}`}`);

  return (
    <div>
      <PageHeader title="Recovery Planner"
        subtitle="Prioritized preservation tasks. Each task cites the graph entities it is based on; suggested backups come from shared skills, teams and projects." />
      <div className="glass p-3 flex flex-wrap items-center gap-3 mb-4">
        <label className="text-sm text-slate-400" htmlFor="scope">Scope:</label>
        <select id="scope" className="input !w-64" value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Whole organization</option>
          {(people.data?.items ?? []).map((p: any) => <option key={p.id} value={p.id}>If {p.name} is unavailable</option>)}
        </select>
        {!person && (
          <select className="input !w-48" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Minimum level">
            {["Critical", "High", "Medium", "Low"].map((l) => <option key={l} value={l}>{l} and above</option>)}
          </select>
        )}
        {plan.data && <span className="text-xs text-slate-500">{plan.data.items.length} items · {plan.data.task_count} tasks</span>}
      </div>

      {plan.loading && !plan.data && <Spinner label="Building plan from graph" />}
      {plan.error && <ErrorBox message={plan.error} onRetry={plan.reload} />}
      {plan.data && plan.data.items.length === 0 && <Card><Empty title="Nothing to recover" hint="No exposed items for this scope." /></Card>}

      <div className="space-y-3">
        {plan.data?.items.map((i: any) => (
          <Card key={i.id}
            title={<span className="flex items-center gap-2"><span className={`text-xs border rounded px-1.5 ${PRI[i.priority]}`}>{i.priority}</span>{i.name}<span className="text-xs text-slate-500 font-normal">{i.type}</span></span>}
            right={<LevelBadge level={i.risk_level} />}>
            <div className="grid lg:grid-cols-3 gap-5 text-sm">
              <div className="lg:col-span-2 space-y-3">
                {i.tasks.length === 0 && <div className="text-slate-400">No open tasks.</div>}
                {i.tasks.map((t: any, k: number) => (
                  <div key={k} className="border-l-2 border-cyan-500/40 pl-3">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] uppercase tracking-wider text-cyan-300">{KIND[t.kind] ?? t.kind}</span>
                      <span className="text-slate-100">{t.action}</span>
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">{t.detail}</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {t.evidence.map((e: any) => <span key={e.id} className="text-[10px] text-slate-400 border border-white/10 rounded px-1.5" title={e.type}>{e.name}</span>)}
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <div className="label mb-1">Suggested backup holders</div>
                  {i.backup_candidates.length ? i.backup_candidates.map((c: any) => (
                    <div key={c.id} className="mb-1"><span className="text-slate-100 text-sm">{c.name}</span><div className="text-slate-500">{c.reasons.join("; ")}</div></div>
                  )) : <div className="text-warn-400">No graph-supported candidate</div>}
                </div>
                <div>
                  <div className="label mb-1">Documents to review</div>
                  {i.documents_to_review.length ? i.documents_to_review.map((d: any) => (
                    <div key={d.id} className="text-slate-300">{d.name} <span className="text-slate-500">{Math.round(d.completeness * 100)}%{d.via ? ` · via ${d.via}` : ""}</span></div>
                  )) : <div className="text-slate-500">None linked</div>}
                </div>
                <div>
                  <div className="label mb-1">Dependencies to verify</div>
                  <div className="text-slate-300">{i.dependencies_to_verify.map((d: any) => d.name).join(", ") || "None"}</div>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
      {plan.data && <Disclaimer text={plan.data.disclaimer} />}
    </div>
  );
}
