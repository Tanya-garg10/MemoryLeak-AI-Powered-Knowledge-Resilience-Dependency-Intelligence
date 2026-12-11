import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { api, useApi } from "../api";
import { Bar, Card, Disclaimer, Empty, ErrorBox, PageHeader, Spinner, useToast } from "../ui";
import type { Nav } from "../App";

const STATUS: Record<string, { label: string; cls: string }> = {
  orphaned: { label: "No remaining holder", cls: "text-red-300 border-red-500/30 bg-red-500/10" },
  single_remaining: { label: "One holder left", cls: "text-orange-300 border-orange-500/30 bg-orange-500/10" },
  covered: { label: "Still covered", cls: "text-cyan-300 border-cyan-500/25 bg-cyan-500/10" },
};

export default function Simulator({ params, go }: { params: Record<string, string>; go: Nav }) {
  const people = useApi<any>("/api/entities?types=Person");
  const [pid, setPid] = useState(params.person ?? "");
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();

  useEffect(() => {
    if (!pid && people.data?.items?.length) setPid(people.data.items[0].id);
  }, [people.data, pid]);

  async function run() {
    setBusy(true);
    setErr(null);
    try {
      setResult(await api("/api/simulate", { body: { person_id: pid } }));
    } catch (e: any) {
      setErr(e.message);
      toast(e.message, "err");
    } finally {
      setBusy(false);
    }
  }

  const impact = result?.impact;
  return (
    <div>
      <PageHeader title="Loss Simulator"
        subtitle="Select a person and simulate their unavailability. The simulation is read-only: it traverses the Relate graph and never changes it." />
      <div className="glass p-3 flex flex-wrap items-center gap-3 mb-4">
        <label className="text-sm text-slate-400" htmlFor="person">Person unavailable:</label>
        <select id="person" className="input !w-64" value={pid} onChange={(e) => setPid(e.target.value)}>
          {(people.data?.items ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name} ({p.category})</option>)}
        </select>
        <button className="btn-primary" onClick={run} disabled={!pid || busy}><Play size={14} /> {busy ? "Simulating" : "Run simulation"}</button>
      </div>
      {people.error && <ErrorBox message={people.error} onRetry={people.reload} />}
      {err && <ErrorBox message={err} />}
      {busy && <Spinner label="Traversing graph" />}
      {!result && !busy && <Card><Empty title="No simulation yet" hint="Choose a person and run the simulation." /></Card>}

      {result && !busy && (
        <div className="space-y-4">
          <div className="grid md:grid-cols-3 gap-4">
            <div className="glass p-4 md:col-span-1">
              <div className="label">Illustrative impact score</div>
              <div className="text-5xl font-semibold text-white mt-2">{impact.score}<span className="text-lg text-slate-500">/100</span></div>
              <div className="text-warn-400 text-sm mt-1">{impact.band}</div>
              <div className="mt-3"><Bar value={impact.score} max={100} color="#fb923c" /></div>
              <p className="text-[11px] text-slate-500 mt-3">{impact.formula}</p>
            </div>
            <div className="glass p-4 md:col-span-2">
              <div className="label">Affected-knowledge report</div>
              <p className="text-sm text-slate-200 mt-2">{result.summary}</p>
              <div className="flex gap-2 mt-4">
                <button className="btn-ghost" onClick={() => go("recovery", { person: result.person.id })}>Generate recovery plan</button>
                <button className="btn-ghost" onClick={() => go("graph", { center: result.person.id })}>View in graph</button>
              </div>
            </div>
          </div>

          <Card title={`Knowledge connected to ${result.person.name} (${result.affected.length})`}>
            {result.affected.length === 0 ? <Empty title="No verified knowledge-holder links" /> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left label"><th className="py-2">Item</th><th>Type</th><th>Status</th><th>Remaining holders</th><th>Docs</th></tr></thead>
                  <tbody className="divide-y divide-white/5">
                    {result.affected.map((a: any) => (
                      <tr key={a.id}>
                        <td className="py-2 text-slate-100">{a.name}</td>
                        <td className="text-slate-400 text-xs">{a.type}</td>
                        <td><span className={`text-xs px-2 py-0.5 rounded-full border ${STATUS[a.status].cls}`}>{STATUS[a.status].label}</span></td>
                        <td className="text-slate-300">{a.remaining_holders.map((h: any) => h.pname).join(", ") || "-"}</td>
                        <td className={a.doc_coverage < 0.5 ? "text-warn-400" : "text-slate-300"}>{Math.round(a.doc_coverage * 100)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid lg:grid-cols-2 gap-4">
            <Card title={`Dependent projects, systems and processes (${result.dependents.length})`}>
              {result.dependents.length === 0 ? <Empty title="Nothing downstream is exposed" /> : (
                <ul className="space-y-3">
                  {result.dependents.map((d: any) => (
                    <li key={d.id} className="text-sm">
                      <div className="text-slate-100">{d.name} <span className="text-xs text-slate-500">{d.type}</span>
                        {d.doc_coverage !== null && d.doc_coverage < 0.5 && <span className="ml-2 text-xs text-warn-400">weak docs ({Math.round(d.doc_coverage * 100)}%)</span>}
                      </div>
                      {d.exposed_via.slice(0, 2).map((v: any, i: number) => (
                        <div key={i} className="text-xs text-slate-500">via {v.path.join(" → ")} ({v.relationships.join(", ")})</div>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Weakly documented exposure">
              {result.weakly_documented_exposed.length === 0 ? <Empty title="No exposed item is weakly documented" /> : (
                <ul className="space-y-1 text-sm">
                  {result.weakly_documented_exposed.map((w: any) => (
                    <li key={w.id} className="flex justify-between"><span>{w.name}</span><span className="text-warn-400">{Math.round(w.doc_coverage * 100)}%</span></li>
                  ))}
                </ul>
              )}
              <details className="mt-4 text-xs text-slate-500">
                <summary className="cursor-pointer">Cypher used</summary>
                <pre className="mt-2 whitespace-pre-wrap break-words text-cyan-300/80">{result.queries.connected}{"\n\n"}{result.queries.traversal}</pre>
              </details>
            </Card>
          </div>
          <Disclaimer text={result.disclaimer} />
        </div>
      )}
    </div>
  );
}
