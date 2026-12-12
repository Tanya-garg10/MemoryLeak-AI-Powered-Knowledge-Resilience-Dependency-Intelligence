import { useEffect, useMemo, useRef, useState } from "react";
import { Background, Controls, Edge, MarkerType, Node, Position, ReactFlow, ReactFlowProvider, useReactFlow } from "@xyflow/react";
import { Wrench, Network, ShieldCheck } from "lucide-react";
import { api, useApi } from "../api";
import { Avatar, Bar, Card, Disclaimer, Empty, ErrorBox, PageHeader, Ring, Skeleton, useToast } from "../ui";
import type { Nav } from "../App";

const STATUS: Record<string, { label: string; color: string; cls: string }> = {
  orphaned: { label: "No remaining holder", color: "#f87171", cls: "text-red-300 border-red-500/30 bg-red-500/10" },
  single_remaining: { label: "One holder left", color: "#fb923c", cls: "text-orange-300 border-orange-500/30 bg-orange-500/10" },
  covered: { label: "Still covered", color: "#22d3ee", cls: "text-cyan-300 border-cyan-500/25 bg-cyan-500/10" },
};
const BAND_COLOR: Record<string, string> = { Severe: "#f87171", Significant: "#fb923c", Moderate: "#fbbf24", Minimal: "#34d399" };

function BlastRadius({ result }: { result: any }) {
  const flow = useReactFlow();
  const { nodes, edges } = useMemo(() => {
    const ns: Node[] = [];
    const es: Edge[] = [];
    const mk = (id: string, label: string, x: number, y: number, color: string, extra = {}): Node => ({
      id, position: { x, y: y + 40 }, data: { label }, sourcePosition: Position.Right, targetPosition: Position.Left,
      style: { background: "#0c1426", color: "#e2e8f0", border: `1.5px solid ${color}`, borderRadius: 10, fontSize: 11, padding: "6px 10px", width: 200, ...extra },
    });
    const exposed = result.affected.filter((a: any) => a.status !== "covered");
    const gap = 54;
    const h = Math.max(exposed.length, result.dependents.length) * gap;
    ns.push(mk("person", result.person.name, 0, h / 2 - 20, "#22d3ee", { fontWeight: 600, boxShadow: "0 0 20px rgba(34,211,238,.4)" }));
    exposed.forEach((a: any, i: number) => {
      const c = STATUS[a.status].color;
      ns.push(mk(a.id, a.name, 300, i * gap + (h - exposed.length * gap) / 2, c));
      es.push({ id: `p-${a.id}`, source: "person", target: a.id, style: { stroke: c, strokeWidth: 1.5 }, markerEnd: { type: MarkerType.ArrowClosed, color: c } });
    });
    const ids = new Set(exposed.map((a: any) => a.id));
    result.dependents.forEach((d: any, i: number) => {
      ns.push(mk(`d-${d.id}`, d.name, 600, i * gap + (h - result.dependents.length * gap) / 2, "#475569"));
      d.exposed_via.forEach((v: any) => {
        if (ids.has(v.subject_id)) es.push({ id: `${v.subject_id}-d-${d.id}`, source: v.subject_id, target: `d-${d.id}`, style: { stroke: "#475569", strokeDasharray: "4 3" }, markerEnd: { type: MarkerType.ArrowClosed, color: "#475569" } });
      });
    });
    return { nodes: ns, edges: es };
  }, [result]);

  useEffect(() => { const t = setTimeout(() => flow.fitView({ padding: 0.15, duration: 300 }), 60); return () => clearTimeout(t); }, [nodes, flow]);
  const rows = Math.max(result.affected.filter((a: any) => a.status !== "covered").length, result.dependents.length, 3);

  return (
    <div className="relative rounded-xl overflow-hidden border border-white/[0.06]" style={{ height: Math.min(520, 140 + rows * 54) }}>
      <ReactFlow nodes={nodes} edges={edges} fitView nodesDraggable={false} nodesConnectable={false} minZoom={0.3}>
        <Background color="#18253f" gap={26} size={1.2} />
        <Controls showInteractive={false} />
      </ReactFlow>
      <div className="absolute top-2 left-0 right-0 flex justify-around text-[10px] uppercase tracking-wider text-slate-500 pointer-events-none">
        <span>Person</span><span>Knowledge left exposed</span><span>Depends on it</span>
      </div>
    </div>
  );
}

export default function Simulator({ params, go }: { params: Record<string, string>; go: Nav }) {
  const people = useApi<any>("/api/entities?types=Person");
  const [pid, setPid] = useState(params.person ?? "");
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const seq = useRef(0);

  async function run(id: string) {
    const my = ++seq.current;
    setPid(id);
    setBusy(true);
    setErr(null);
    try {
      const r = await api("/api/simulate", { body: { person_id: id } });
      if (my === seq.current) setResult(r);
    } catch (e: any) {
      if (my === seq.current) { setErr(e.message); toast(e.message, "err"); }
    } finally {
      if (my === seq.current) setBusy(false);
    }
  }
  useEffect(() => { if (params.person) run(params.person); /* eslint-disable-next-line */ }, []);

  const impact = result?.impact;
  const bandColor = impact ? BAND_COLOR[impact.band] : "#22d3ee";

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Read-only simulation" title="Knowledge loss simulator"
        subtitle="Choose a person to simulate their unavailability. Relate traverses the graph to find knowledge left without a verified holder and everything that depends on it. The source graph is never changed." />

      <div>
        <div className="label mb-2">Who becomes unavailable?</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {people.loading && !people.data && Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-[68px]" />)}
          {(people.data?.items ?? []).map((p: any) => {
            const on = pid === p.id;
            return (
              <button key={p.id} onClick={() => run(p.id)} aria-pressed={on} disabled={busy && on}
                className={`panel panel-hover p-3 flex items-center gap-3 text-left ${on ? "!border-cyan-400/60 !bg-cyan-400/[0.06]" : ""}`}>
                <Avatar name={p.name} size={38} ring={on ? "#22d3ee" : undefined} />
                <div className="min-w-0">
                  <div className="text-sm text-slate-100 truncate">{p.name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{p.category}</div>
                </div>
              </button>
            );
          })}
        </div>
        {people.error && <div className="mt-3"><ErrorBox message={people.error} onRetry={people.reload} /></div>}
      </div>

      {err && <ErrorBox message={err} />}
      {busy && (
        <div className="grid md:grid-cols-3 gap-4"><Skeleton className="h-48" /><Skeleton className="h-48 md:col-span-2" /></div>
      )}
      {!result && !busy && !err && (
        <Card><Empty title="Pick a person to run the simulation" hint="The result appears here immediately." icon={<ShieldCheck size={18} />} /></Card>
      )}

      {result && !busy && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-3 gap-5">
            <Card title="Illustrative impact" className="md:col-span-1">
              <div className="flex items-center gap-5">
                <Ring value={impact.score} color={bandColor} size={120} stroke={10} label={impact.score} sub="of 100" />
                <div>
                  <div className="text-lg font-semibold" style={{ color: bandColor }}>{impact.band}</div>
                  <div className="text-xs text-slate-500 mt-1">{result.orphaned_count} orphaned · {result.dependents.length} dependents</div>
                </div>
              </div>
              <details className="mt-4 text-[11px] text-slate-500"><summary className="cursor-pointer hover:text-slate-300">How is this calculated?</summary><p className="mt-2 leading-relaxed">{impact.formula}</p></details>
            </Card>
            <Card title={`If ${result.person.name} became unavailable`} className="md:col-span-2">
              <p className="text-sm text-slate-300 leading-relaxed">{result.summary}</p>
              <div className="flex flex-wrap gap-2 mt-4">
                <button className="btn-primary" onClick={() => go("recovery", { person: result.person.id })}><Wrench size={15} /> Generate recovery plan</button>
                <button className="btn-ghost" onClick={() => go("graph", { center: result.person.id })}><Network size={15} /> View in graph</button>
              </div>
            </Card>
          </div>

          <Card title="Blast radius" subtitle="Person → knowledge left exposed → projects, systems and processes that depend on it">
            {result.affected.some((a: any) => a.status !== "covered") ? (
              <ReactFlowProvider><BlastRadius result={result} /></ReactFlowProvider>
            ) : <Empty title="Nothing is left exposed" hint="Every item this person holds has at least two other verified holders." icon={<ShieldCheck size={18} />} />}
          </Card>

          <Card title={`Knowledge connected to ${result.person.name}`} subtitle={`${result.affected.length} item(s)`} pad={false}>
            {result.affected.length === 0 ? <Empty title="No verified knowledge-holder links" /> : (
              <div className="overflow-x-auto px-5 pb-5">
                <table className="w-full text-sm">
                  <thead><tr className="text-left label"><th className="py-2 font-medium">Item</th><th className="font-medium">Status</th><th className="font-medium">Remaining holders</th><th className="font-medium">Docs</th></tr></thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {result.affected.map((a: any) => (
                      <tr key={a.id}>
                        <td className="py-2.5"><div className="text-slate-100">{a.name}</div><div className="text-[11px] text-slate-500">{a.type}</div></td>
                        <td><span className={`text-xs px-2 py-0.5 rounded-full border ${STATUS[a.status].cls}`}>{STATUS[a.status].label}</span></td>
                        <td className="text-slate-300">{a.remaining_holders.map((h: any) => h.pname).join(", ") || "-"}</td>
                        <td className="w-28"><div className="text-xs mb-1" style={{ color: a.doc_coverage < 0.5 ? "#fb923c" : "#94a3b8" }}>{Math.round(a.doc_coverage * 100)}%</div><Bar value={a.doc_coverage} color={a.doc_coverage < 0.5 ? "#fb923c" : "#22d3ee"} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid lg:grid-cols-2 gap-5">
            <Card title={`Dependent projects, systems and processes (${result.dependents.length})`}>
              {result.dependents.length === 0 ? <Empty title="Nothing downstream is exposed" /> : (
                <ul className="space-y-3">
                  {result.dependents.map((d: any) => (
                    <li key={d.id} className="text-sm">
                      <div className="text-slate-100 flex items-center gap-2">{d.name} <span className="chip">{d.type}</span>
                        {d.doc_coverage !== null && d.doc_coverage < 0.5 && <span className="text-xs text-warn-400">weak docs {Math.round(d.doc_coverage * 100)}%</span>}
                      </div>
                      {d.exposed_via.slice(0, 2).map((v: any, i: number) => (
                        <div key={i} className="text-xs text-slate-500">via {v.path.join(" → ")}</div>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Weakly documented exposure" subtitle="Exposed items with documentation below 50%">
              {result.weakly_documented_exposed.length === 0 ? <Empty title="No exposed item is weakly documented" /> : (
                <ul className="space-y-2 text-sm">
                  {result.weakly_documented_exposed.map((w: any) => (
                    <li key={w.id} className="flex justify-between"><span>{w.name}</span><span className="text-warn-400">{Math.round(w.doc_coverage * 100)}%</span></li>
                  ))}
                </ul>
              )}
              <details className="mt-5 text-xs text-slate-500">
                <summary className="cursor-pointer hover:text-slate-300">Cypher used</summary>
                <pre className="mt-2 whitespace-pre-wrap break-words text-cyan-300/80 bg-ink-900 rounded-lg p-3">{result.queries.connected}{"\n\n"}{result.queries.traversal}</pre>
              </details>
            </Card>
          </div>
          <Disclaimer text={result.disclaimer} />
        </div>
      )}
    </div>
  );
}
