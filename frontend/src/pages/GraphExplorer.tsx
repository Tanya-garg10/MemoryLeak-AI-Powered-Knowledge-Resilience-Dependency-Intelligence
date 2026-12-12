import { Fragment, memo, useEffect, useMemo, useState } from "react";
import {
  Background, Controls, Edge, Handle, MarkerType, MiniMap, Node, NodeProps, Position, ReactFlow, ReactFlowProvider, useReactFlow,
} from "@xyflow/react";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from "d3-force";
import { FlaskConical, Search, ShieldAlert, X } from "lucide-react";
import { LEVEL_COLOR, TYPE_COLOR, useApi } from "../api";
import { TypeIcon, typeLabel } from "../typeMeta";
import { Avatar, Bar, Card, ErrorBox, LevelBadge, PageHeader, Spinner } from "../ui";
import type { Nav } from "../App";

const TYPES = Object.keys(TYPE_COLOR);

/** Deterministic force layout (d3-force, fixed tick count) so the same graph always looks the same. */
function forceLayout(nodes: any[], edges: any[]): Record<string, { x: number; y: number }> {
  const sim = nodes.map((n) => ({ id: n.id as string, x: 0, y: 0 }));
  const idx = new Map(sim.map((n) => [n.id, n]));
  const links = edges.filter((e) => idx.has(e.source) && idx.has(e.target)).map((e) => ({ source: e.source, target: e.target }));
  const s = forceSimulation(sim as any)
    .force("link", forceLink(links as any).id((d: any) => d.id).distance(110).strength(0.5))
    .force("charge", forceManyBody().strength(-360))
    .force("collide", forceCollide(70))
    .force("x", forceX(0).strength(0.025))
    .force("y", forceY(0).strength(0.09))
    .force("center", forceCenter(0, 0))
    .stop();
  for (let i = 0; i < 320; i++) s.tick();
  return Object.fromEntries(sim.map((n) => [n.id, { x: n.x, y: n.y }]));
}

type KData = { name: string; label: string; level?: string; selected: boolean; dim: boolean; match: boolean };

const KNode = memo(({ data }: NodeProps) => {
  const d = data as KData;
  const color = TYPE_COLOR[d.label] ?? "#94a3b8";
  return (
    <div
      className="flex items-center gap-1.5 rounded-full pl-1 pr-3 py-1 text-[13px] font-medium text-slate-100 whitespace-nowrap transition-opacity"
      style={{
        background: "#0c1426", opacity: d.dim ? 0.25 : 1, maxWidth: 210,
        border: `1.5px solid ${d.selected ? "#fff" : d.match ? "#fb923c" : color + "aa"}`,
        boxShadow: d.selected ? `0 0 0 3px ${color}44, 0 0 18px ${color}88` : d.level === "Critical" ? "0 0 12px rgba(248,113,113,.45)" : undefined,
      }}>
      <Handle type="target" position={Position.Top} style={{ opacity: 0, left: "50%", top: "50%", width: 1, height: 1, minWidth: 0, minHeight: 0 }} />
      <Handle type="source" position={Position.Bottom} style={{ opacity: 0, left: "50%", top: "50%", width: 1, height: 1, minWidth: 0, minHeight: 0 }} />
      <span className="w-6 h-6 rounded-full grid place-items-center shrink-0" style={{ background: color + "26", color }}><TypeIcon type={d.label} size={13} /></span>
      <span className="truncate">{d.name}</span>
      {d.level && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: LEVEL_COLOR[d.level] }} title={`${d.level} risk`} />}
    </div>
  );
});
const nodeTypes = { k: KNode };

function Inner({ params, go }: { params: Record<string, string>; go: Nav }) {
  const [types, setTypes] = useState<string[]>(params.types ? params.types.split(",").filter((t) => TYPES.includes(t)) : TYPES);
  const [center, setCenter] = useState<string | null>(params.center ?? null);
  const [hops, setHops] = useState(2);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(params.center ?? null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  const path = `/api/graph?types=${types.join(",")}${center ? `&center=${encodeURIComponent(center)}&hops=${hops}` : ""}`;
  const graph = useApi<any>(types.length ? path : null);
  const risks = useApi<any>("/api/risks");
  const detail = useApi<any>(selected ? `/api/graph/node/${encodeURIComponent(selected)}` : null);
  const flow = useReactFlow();

  const levelOf = useMemo(() => {
    const m: Record<string, string> = {};
    (risks.data?.items ?? []).forEach((r: any) => (m[r.id] = r.level));
    return m;
  }, [risks.data]);

  const positions = useMemo(() => (graph.data ? forceLayout(graph.data.nodes, graph.data.edges) : {}), [graph.data]);

  const matches = useMemo(() => {
    if (!q.trim() || !graph.data) return new Set<string>();
    const s = q.toLowerCase();
    return new Set<string>(graph.data.nodes.filter((n: any) => n.name.toLowerCase().includes(s)).map((n: any) => n.id));
  }, [q, graph.data]);

  const neighbors = useMemo(() => {
    const s = new Set<string>();
    if (!selected || !graph.data) return s;
    graph.data.edges.forEach((e: any) => {
      if (e.source === selected) s.add(e.target);
      if (e.target === selected) s.add(e.source);
    });
    return s;
  }, [selected, graph.data]);

  const { nodes, edges } = useMemo(() => {
    if (!graph.data) return { nodes: [] as Node[], edges: [] as Edge[] };
    const focus = selected !== null;
    const searching = q.trim().length > 0;
    const ns: Node[] = graph.data.nodes.map((n: any) => {
      const hit = matches.has(n.id);
      const near = n.id === selected || neighbors.has(n.id);
      const dim = (focus && !near) || (searching && !hit && !(focus && near));
      return {
        id: n.id, type: "k", position: positions[n.id] ?? { x: 0, y: 0 },
        data: { name: n.name, label: n.label, level: levelOf[n.id], selected: n.id === selected, dim, match: hit } satisfies KData,
      };
    });
    const es: Edge[] = graph.data.edges
      .filter((e: any) => !verifiedOnly || e.properties?.verified)
      .map((e: any) => {
        const hot = !!selected && (e.source === selected || e.target === selected);
        const unverified = !e.properties?.verified;
        const col = hot ? "#22d3ee" : "#2a3a5c";
        return {
          id: e.id, source: e.source, target: e.target, label: hot ? e.type.replace("_", " ") : undefined,
          markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12, color: col },
          style: { stroke: col, strokeWidth: hot ? 2 : 1, strokeDasharray: unverified ? "5 4" : undefined, opacity: selected && !hot ? 0.1 : 0.9 },
          labelStyle: { fill: "#67e8f9", fontSize: 10 }, labelBgStyle: { fill: "#080e1c" }, labelBgPadding: [4, 2] as [number, number],
        };
      });
    return { nodes: ns, edges: es };
  }, [graph.data, positions, selected, neighbors, matches, q, verifiedOnly, levelOf]);

  useEffect(() => {
    const t = setTimeout(() => flow.fitView({ duration: 350, padding: 0.18 }), 60);
    return () => clearTimeout(t);
  }, [graph.data, flow]);

  const toggle = (t: string) => setTypes((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  const d = detail.data;
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    graph.data?.nodes.forEach((n: any) => (c[n.label] = (c[n.label] ?? 0) + 1));
    return c;
  }, [graph.data]);

  function onSearchKey(e: React.KeyboardEvent) {
    if (e.key === "Enter" && matches.size) {
      const id = [...matches][0];
      setSelected(id);
      flow.fitView({ nodes: [{ id }], duration: 400, maxZoom: 1.4, padding: 0.8 });
    }
  }

  return (
    <div>
      <PageHeader eyebrow="Live from Relate" title="Knowledge graph"
        subtitle="Every node and edge below is a Cypher query result. Click a node to focus its connections. Dashed edges are unverified; the dot marks risk level." />
      <div>
        <div className="space-y-3 min-w-0">
          <div className="panel p-3 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-3 text-slate-500" />
              <input className="input !pl-9" placeholder="Find a node (Enter to jump)" value={q} onChange={(e) => setQ(e.target.value)}
                onKeyDown={onSearchKey} aria-label="Search nodes" />
            </div>
            {center && (
              <div className="flex items-center gap-2 text-xs">
                <select className="input !w-auto !py-1.5" value={hops} onChange={(e) => setHops(+e.target.value)} aria-label="Hops">
                  {[1, 2, 3, 4].map((h) => <option key={h} value={h}>{h} hop{h > 1 ? "s" : ""}</option>)}
                </select>
                <button className="btn-ghost !py-1.5" onClick={() => setCenter(null)}>Show full graph</button>
              </div>
            )}
            <label className="text-xs text-slate-400 flex items-center gap-1.5 cursor-pointer select-none">
              <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} /> Verified edges only
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TYPES.map((t) => {
              const on = types.includes(t);
              return (
                <button key={t} onClick={() => toggle(t)} aria-pressed={on} title={`${on ? "Hide" : "Show"} ${typeLabel(t)}`}
                  className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border transition ${on ? "bg-white/[0.06] text-slate-100" : "opacity-40 text-slate-500"}`}
                  style={{ borderColor: on ? TYPE_COLOR[t] + "88" : "rgba(255,255,255,.1)" }}>
                  <span style={{ color: TYPE_COLOR[t] }}><TypeIcon type={t} size={12} /></span>{typeLabel(t)}
                  {counts[t] !== undefined && <span className="text-slate-500">{counts[t]}</span>}
                </button>
              );
            })}
          </div>

          <div className="panel h-[70vh] min-h-[480px] overflow-hidden relative">
            {graph.loading && !graph.data && <div className="p-6"><Spinner label="Running graph query" /></div>}
            {graph.error && <div className="p-4"><ErrorBox message={graph.error} onRetry={graph.reload} /></div>}
            {types.length === 0 && <div className="p-10 text-center text-slate-400 text-sm">Select at least one node type.</div>}
            {graph.data && graph.data.nodes.length === 0 && types.length > 0 && <div className="p-10 text-center text-slate-400 text-sm">No nodes match.</div>}
            {graph.data && graph.data.nodes.length > 0 && (
              <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView minZoom={0.15} maxZoom={2.2}
                nodesConnectable={false} nodesDraggable onNodeClick={(_, n) => setSelected(n.id)} onPaneClick={() => setSelected(null)}>
                <Background color="#18253f" gap={26} size={1.2} />
                <Controls showInteractive={false} />
                <MiniMap pannable zoomable maskColor="rgba(5,9,18,.75)"
                  nodeColor={(n) => TYPE_COLOR[(n.data as KData)?.label] ?? "#555"} />
              </ReactFlow>
            )}
            {selected && (
              <Card title="Node details" right={selected && <button onClick={() => setSelected(null)} aria-label="Clear selection"><X size={15} className="text-slate-500 hover:text-white" /></button>}
                className="absolute right-3 top-3 w-[350px] max-w-[calc(100%-1.5rem)] max-h-[calc(100%-1.5rem)] overflow-y-auto z-10 !bg-ink-900/95 shadow-2xl shadow-black/60">
                {!selected && (
                  <div className="text-sm text-slate-400 py-6 text-center">
                    <div className="mx-auto w-10 h-10 rounded-xl bg-white/5 grid place-items-center mb-3"><Search size={16} /></div>
                    Select a node to inspect its properties, relationships and risk.
                  </div>
                )}
                {selected && detail.loading && !d && <Spinner />}
                {detail.error && <ErrorBox message={detail.error} />}
                {d && (
                  <div className="space-y-5 text-sm">
                    <div className="flex items-start gap-3">
                      {d.node.label === "Person" ? <Avatar name={d.node.name} size={44} /> :
                        <span className="w-11 h-11 rounded-xl grid place-items-center shrink-0" style={{ background: TYPE_COLOR[d.node.label] + "22", color: TYPE_COLOR[d.node.label] }}><TypeIcon type={d.node.label} size={20} /></span>}
                      <div className="min-w-0">
                        <div className="text-[11px] uppercase tracking-wider" style={{ color: TYPE_COLOR[d.node.label] }}>{typeLabel(d.node.label)}</div>
                        <div className="text-base font-semibold text-white leading-tight">{d.node.name}</div>
                        <div className="text-xs text-slate-400 mt-1">{d.node.description}</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button className="btn-ghost !py-1.5 !text-xs" onClick={() => setCenter(d.node.id)}>Explore {hops} hops</button>
                      {d.node.label === "Person" && <button className="btn-primary !py-1.5 !text-xs" onClick={() => go("sim", { person: d.node.id })}><FlaskConical size={13} /> Simulate loss</button>}
                      {d.risk && <button className="btn-ghost !py-1.5 !text-xs" onClick={() => go("risk", { open: d.node.id })}><ShieldAlert size={13} /> Risk details</button>}
                    </div>

                    {d.risk && (
                      <div className="rounded-xl border border-white/10 p-3 space-y-2.5">
                        <div className="flex items-center justify-between"><span className="label">Risk · {d.risk.score}/83</span><LevelBadge level={d.risk.level} /></div>
                        {d.risk.factors.map((f: any) => (
                          <div key={f.key} title={f.detail}>
                            <div className="flex justify-between text-xs text-slate-300"><span>{f.label}</span><span className="text-slate-500">{f.points}/{f.max_points}</span></div>
                            <Bar value={f.points} max={f.max_points} color={LEVEL_COLOR[d.risk.level]} />
                          </div>
                        ))}
                      </div>
                    )}

                    <div>
                      <div className="label mb-2">Properties</div>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
                        {["category", "importance", "criticality", "documentation_status", "completeness", "last_verified", "source", "confidence", "synthetic"]
                          .filter((k) => d.node[k] !== undefined).map((k) => (
                            <Fragment key={k}><dt className="text-slate-500">{k.replace("_", " ")}</dt><dd className="text-slate-200">{String(d.node[k])}</dd></Fragment>
                          ))}
                      </dl>
                    </div>

                    <div>
                      <div className="label mb-2">Relationships ({d.relationships.length})</div>
                      <ul className="space-y-0.5">
                        {d.relationships.map((r: any, i: number) => (
                          <li key={i}>
                            <button className="text-left w-full hover:bg-white/5 rounded-lg px-2 py-1.5 flex items-center gap-2"
                              onClick={() => setSelected(r.other_id)} title={r.properties.evidence ?? ""}>
                              <span style={{ color: TYPE_COLOR[r.other_label] }}><TypeIcon type={r.other_label} size={12} /></span>
                              <span className="flex-1 min-w-0">
                                <span className="block text-slate-100 truncate">{r.other_name}</span>
                                <span className="block text-[10px] text-slate-500">{r.direction === "out" ? "→" : "←"} {r.type.replace("_", " ")}</span>
                              </span>
                              {!r.properties.verified && <span className="text-[10px] text-warn-400">unverified</span>}
                              {r.properties.inferred && <span className="text-[10px] text-slate-500">inferred</span>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </Card>
            )}
            <div className="absolute left-3 top-3 panel !rounded-lg px-3 py-2 text-[11px] text-slate-400 flex items-center gap-3 pointer-events-none">
              {["Critical", "High", "Medium", "Low"].map((l) => (
                <span key={l} className="flex items-center gap-1"><i className="w-2 h-2 rounded-full" style={{ background: LEVEL_COLOR[l] }} />{l}</span>
              ))}
            </div>
          </div>
          {graph.data && (
            <div className="text-xs text-slate-500">
              {graph.data.nodes.length} nodes and {graph.data.edges.length} relationships returned by Relate
              {graph.data.truncated ? " (truncated; filter or choose a center node)" : ""}.
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

export default function GraphExplorer({ params, go }: { params: Record<string, string>; go: Nav }) {
  return (
    <ReactFlowProvider>
      <Inner params={params} go={go} />
    </ReactFlowProvider>
  );
}
