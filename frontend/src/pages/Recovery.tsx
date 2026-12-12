import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Download, FileText, UserPlus } from "lucide-react";
import { useApi } from "../api";
import { TypeIcon } from "../typeMeta";
import { Avatar, Bar, Card, Disclaimer, Empty, ErrorBox, LevelBadge, PageHeader, Skeleton, useToast } from "../ui";

const KIND: Record<string, string> = {
  assign_owner: "Assign owner", add_backup: "Add backup", document: "Document", handover: "Handover", verify: "Verify",
};
const PRI: Record<string, { color: string; label: string }> = {
  P1: { color: "#f87171", label: "P1 · Act now" },
  P2: { color: "#fb923c", label: "P2 · Next" },
  P3: { color: "#fbbf24", label: "P3 · Plan" },
  P4: { color: "#22d3ee", label: "P4 · Monitor" },
};

export default function Recovery({ params }: { params: Record<string, string> }) {
  const [person, setPerson] = useState(params.person ?? "");
  const [level, setLevel] = useState("Medium");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toast = useToast();
  const people = useApi<any>("/api/entities?types=Person");
  const plan = useApi<any>(`/api/recovery-plan?${person ? `person_id=${person}` : `min_level=${level}`}`);

  const storeKey = `memoryleak-done:${person || `org-${level}`}`;
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => {
    try { setDone(new Set(JSON.parse(localStorage.getItem(storeKey) ?? "[]"))); } catch { setDone(new Set()); }
  }, [storeKey]);
  const toggleDone = (k: string) => setDone((s) => {
    const n = new Set(s);
    n.has(k) ? n.delete(k) : n.add(k);
    try { localStorage.setItem(storeKey, JSON.stringify([...n])); } catch { /* storage unavailable */ }
    return n;
  });

  const groups = useMemo(() => {
    const g: Record<string, any[]> = {};
    (plan.data?.items ?? []).forEach((i: any) => (g[i.priority] ??= []).push(i));
    return g;
  }, [plan.data]);
  const total = plan.data?.task_count ?? 0;
  const finished = (plan.data?.items ?? []).reduce((a: number, i: any) => a + i.tasks.filter((_: any, k: number) => done.has(`${i.id}:${k}`)).length, 0);

  function exportMd() {
    if (!plan.data) return;
    const who = plan.data.scope.person ? `If ${plan.data.scope.person.name} is unavailable` : `Organization (${level} and above)`;
    const lines = [`# Knowledge recovery plan: ${who}`, "", `_${plan.data.disclaimer}_`, ""];
    plan.data.items.forEach((i: any) => {
      lines.push(`## ${i.priority} ${i.name} (${i.risk_level}, ${i.risk_score})`, "");
      i.tasks.forEach((t: any, k: number) => lines.push(`- [${done.has(`${i.id}:${k}`) ? "x" : " "}] **${t.action}** ${t.detail}`));
      if (i.backup_candidates.length) lines.push("", `Suggested backups: ${i.backup_candidates.map((c: any) => c.name).join(", ")}`);
      lines.push("");
    });
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "recovery-plan.md" });
    a.click();
    URL.revokeObjectURL(url);
    toast("Plan exported as recovery-plan.md");
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Traceable to graph evidence" title="Recovery planner"
        subtitle="Prioritized preservation tasks. Each task cites the graph entities it is based on, and backup suggestions come from shared skills, teams and projects."
        right={plan.data && plan.data.items.length > 0 && <button className="btn-ghost" onClick={exportMd}><Download size={15} /> Export Markdown</button>} />

      <div className="panel p-3 flex flex-wrap items-center gap-3">
        <label className="text-sm text-slate-400" htmlFor="scope">Scope</label>
        <select id="scope" className="input !w-64" value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Whole organization</option>
          {(people.data?.items ?? []).map((p: any) => <option key={p.id} value={p.id}>If {p.name} is unavailable</option>)}
        </select>
        {!person && (
          <select className="input !w-48" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Minimum level">
            {["Critical", "High", "Medium", "Low"].map((l) => <option key={l} value={l}>{l} and above</option>)}
          </select>
        )}
        {plan.data && (
          <div className="ml-auto flex items-center gap-3 min-w-[200px]">
            <div className="flex-1"><Bar value={finished} max={Math.max(1, total)} color="#34d399" h="h-2" /></div>
            <span className="text-xs text-slate-400 tabular-nums" title="Progress is stored in this browser only">{finished}/{total} done</span>
          </div>
        )}
      </div>

      {plan.loading && !plan.data && <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>}
      {plan.error && <ErrorBox message={plan.error} onRetry={plan.reload} />}
      {plan.data && plan.data.items.length === 0 && <Card><Empty title="Nothing to recover" hint="No exposed items for this scope." /></Card>}

      {["P1", "P2", "P3", "P4"].filter((p) => groups[p]).map((p) => (
        <section key={p} className="space-y-2">
          <div className="flex items-center gap-2 label"><i className="w-2.5 h-2.5 rounded-full" style={{ background: PRI[p].color }} />{PRI[p].label}<span className="text-slate-600">({groups[p].length})</span></div>
          {groups[p].map((i: any) => {
            const isOpen = open.has(i.id);
            const n = i.tasks.filter((_: any, k: number) => done.has(`${i.id}:${k}`)).length;
            return (
              <div key={i.id} className="panel overflow-hidden" style={{ borderLeft: `3px solid ${PRI[p].color}` }}>
                <button className="w-full flex items-center gap-3 p-4 text-left hover:bg-white/[0.03]" aria-expanded={isOpen}
                  onClick={() => setOpen((s) => { const x = new Set(s); x.has(i.id) ? x.delete(i.id) : x.add(i.id); return x; })}>
                  <span className="w-9 h-9 rounded-xl bg-white/5 grid place-items-center text-slate-300"><TypeIcon type={i.type} size={16} /></span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-100">{i.name}</div>
                    <div className="text-xs text-slate-500">{i.tasks.length} task(s) · {n} done{i.backup_candidates[0] ? ` · suggested backup ${i.backup_candidates[0].name}` : ""}</div>
                  </div>
                  <LevelBadge level={i.risk_level} />
                  <ChevronDown size={16} className={`text-slate-500 transition ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="border-t border-white/[0.08] p-5 grid lg:grid-cols-3 gap-6 text-sm fade-in">
                    <div className="lg:col-span-2 space-y-3">
                      {i.tasks.length === 0 && <div className="text-slate-400">No open tasks.</div>}
                      {i.tasks.map((t: any, k: number) => {
                        const key = `${i.id}:${k}`;
                        const d = done.has(key);
                        return (
                          <div key={k} className={`flex gap-3 rounded-xl border border-white/[0.07] p-3 ${d ? "opacity-50" : ""}`}>
                            <button onClick={() => toggleDone(key)} role="checkbox" aria-checked={d} aria-label={`Mark done: ${t.action}`}
                              className={`mt-0.5 w-5 h-5 rounded-md border grid place-items-center shrink-0 transition ${d ? "bg-emerald-400 border-emerald-400 text-ink-950" : "border-white/25 hover:border-cyan-400"}`}>
                              {d && <Check size={13} strokeWidth={3} />}
                            </button>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="chip !text-cyan-300 !border-cyan-400/30 uppercase tracking-wider !text-[10px]">{KIND[t.kind] ?? t.kind}</span>
                                <span className={`text-slate-100 ${d ? "line-through" : ""}`}>{t.action}</span>
                              </div>
                              <div className="text-xs text-slate-400 mt-1">{t.detail}</div>
                              <div className="flex flex-wrap gap-1 mt-2">
                                {t.evidence.map((e: any) => <span key={e.id} className="chip !text-[10px]" title={e.type}>{e.name}</span>)}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="space-y-5 text-xs">
                      <div>
                        <div className="label mb-2 flex items-center gap-1"><UserPlus size={12} /> Suggested backup holders</div>
                        {i.backup_candidates.length ? i.backup_candidates.map((c: any) => (
                          <div key={c.id} className="flex gap-2.5 mb-2.5"><Avatar name={c.name} size={28} />
                            <div><div className="text-slate-100 text-sm">{c.name}</div><div className="text-slate-500">{c.reasons.join("; ")}</div></div></div>
                        )) : <div className="text-warn-400">No graph-supported candidate</div>}
                      </div>
                      <div>
                        <div className="label mb-2 flex items-center gap-1"><FileText size={12} /> Documents to review</div>
                        {i.documents_to_review.length ? i.documents_to_review.map((d: any) => (
                          <div key={d.id} className="text-slate-300 mb-1">{d.name} <span className="text-slate-500">{Math.round(d.completeness * 100)}%{d.via ? ` · via ${d.via}` : ""}</span></div>
                        )) : <div className="text-slate-500">None linked</div>}
                      </div>
                      <div>
                        <div className="label mb-2">Dependencies to verify</div>
                        <div className="flex flex-wrap gap-1">{i.dependencies_to_verify.map((d: any) => <span key={d.id} className="chip">{d.name}</span>)}
                          {i.dependencies_to_verify.length === 0 && <span className="text-slate-500">None</span>}</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
      {plan.data && <Disclaimer text={plan.data.disclaimer} />}
    </div>
  );
}
