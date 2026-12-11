import { Fragment, useEffect, useMemo, useState } from "react";
import {
  Background, Controls, Edge, MarkerType, MiniMap, Node, ReactFlow, ReactFlowProvider, useReactFlow,
} from "@xyflow/react";
import { Search, X } from "lucide-react";
import { LEVEL_COLOR, TYPE_COLOR, useApi } from "../api";
import { Bar, Card, ErrorBox, LevelBadge, PageHeader, Spinner } from "../ui";

const TYPES = Object.keys(TYPE_COLOR);

/** Deterministic cluster layout: one ring per node type, rings spaced radially. */
function layout(nodes: any[]): Record<string, { x: number; y: number }> {
  const groups: Record<string, any[]> = {};
  nodes.forEach((n) => (groups[n.label] ??= []).push(n));
  const order = ["Team", "Person", "Project", "System", "Process", "KnowledgeAsset", "Skill", "Document", "Repository", "Decision"];
  const pos: Record<string, { x: number; y: number }> = {};
  let ring = 0;
  for (const t of order) {
    const list = groups[t];
    if (!list) continue;
    const r = 140 + ring * 130 + Math.max(0, list.length - 8) * 10;
    list.forEach((n, i) => {
      const a = (2 * Math.PI * i) / list.length + ring * 0.5;
      pos[n.id] = { x: Math.cos(a) * r, y: Math.sin(a) * r };
    });
    ring++;
  }
  return pos;
}

function Inner({ params }: { params: Record<string, string> }) {
  const [types, setTypes] = useState<string[]>(TYPES);
  const [center, setCenter] = useState<string | null>(params.center ?? null);
  const [hops, setHops] = useState(2);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(params.center ?? null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  const path = `/api/graph?types=${types.join(",")}${center ? `&center=${encodeURIComponent(center)}&hops=${hops}` : ""}`;
  const graph = useApi<any>(types.length ? path : null);
  const detail = useApi<any>(selected ? `/api/graph/node/${encodeURIComponent(selected)}` : null);
  const flow = useReactFlow();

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
    const pos = layout(graph.data.nodes);
    const focus = selected !== null;
    const ns: Node[] = graph.data.nodes.map((n: any) => {
      const hit = matches.has(n.id);
      const on = !focus || n.id === selected || neighbors.has(n.id);
      const dim = (focus && !on) || (q.trim() && !hit && !on);
      return {
        id: n.id, position: pos[n.id] ?? { x: 0, y: 0 }, data: { label: n.name },
        style: {
          background: "#0d1628", color: "#e2e8f0", fontSize: 11, padding: "4px 8px", borderRadius: 8, width: "auto", maxWidth: 150,
          border: `1.5px solid ${n.id === selected ? "#fff" : hit ? "#fb923c" : TYPE_COLOR[n.label]}`,
          boxShadow: n.id === selected ? `0 0 14px ${TYPE_COLOR[n.label]}` : undefined,
          opacity: dim ? 0.18 : 1,
        },
      };
    });
    const es: Edge[] = graph.data.edges
      .filter((e: any) => !verifiedOnly || e.properties?.verified)
      .map((e: any) => {
        const hot = selected && (e.source === selected || e.target === selected);
        const unverified = !e.properties?.verified;
        return {
          id: e.id, source: e.source, target: e.target, label: hot ? e.type : undefined,
          markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12, color: hot ? "#22d3ee" : "#334155" },
          style: { stroke: hot ? "#22d3ee" : "#334155", strokeWidth: hot ? 2 : 1, strokeDasharray: unverified ? "4 3" : undefined, opacity: selected && !hot ? 0.12 : 1 },
          labelStyle: { fill: "#22d3ee", fontSize: 10 }, labelBgStyle: { fill: "#080e1c" },
        };
      });
    return { nodes: ns, edges: es };
  }, [graph.data, selected, neighbors, matches, q, verifiedOnly]);

  useEffect(() => {
    const t = setTimeout(() => flow.fitView({ duration: 300, padding: 0.15 }), 50);
    return () => clearTimeout(t);
  }, [graph.data, flow]);

  const toggle = (t: string) => setTypes((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  const d = detail.data;

  return (
    <div>
      <PageHeader
        title="Knowledge Graph"
        subtitle="Nodes and relationships returned by Cypher queries against the Relate store. Click a node to highlight its connections; dashed edges are unverified."
      />
      <div className="grid xl:grid-cols-[1fr_340px] gap-4">
        <div className="space-y-3 min-w-0">
          <div className="glass p-3 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[180px]">
              <Search size={14} className="absolute left-3 top-3 text-slate-500" />
              <input className="input !pl-8" placeholder="Search nodes by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search nodes" />
            </div>
            {center && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400">Showing {hops}-hop neighborhood</span>
                <select className="input !w-auto !py-1" value={hops} onChange={(e) => setHops(+e.target.value)} aria-label="Hops">
                  {[1, 2, 3, 4].map((h) => <option key={h} value={h}>{h} hop{h > 1 ? "s" : ""}</option>)}
                </select>
                <button className="btn-ghost !py-1" onClick={() => setCenter(null)}>Show full graph</button>
              </div>
            )}
            <label className="text-xs text-slate-400 flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} /> Verified edges only
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TYPES.map((t) => (
              <button key={t} onClick={() => toggle(t)} title={`Toggle ${t}`}
                className={`text-xs px-2 py-1 rounded-full border transition ${types.includes(t) ? "bg-white/5 text-slate-100" : "opacity-40 text-slate-500"}`}
                style={{ borderColor: TYPE_COLOR[t] }}>
                <span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: TYPE_COLOR[t] }} />{t}
              </button>
            ))}
          </div>
          <div className="glass h-[62vh] min-h-[420px] overflow-hidden relative">
            {graph.loading && !graph.data && <Spinner label="Running graph query" />}
            {graph.error && <div className="p-4"><ErrorBox message={graph.error} onRetry={graph.reload} /></div>}
            {types.length === 0 && <div className="p-8 text-center text-slate-400 text-sm">Select at least one node type.</div>}
            {graph.data && (
              <ReactFlow nodes={nodes} edges={edges} fitView minZoom={0.1} nodesConnectable={false}
                onNodeClick={(_, n) => setSelected(n.id)} onPaneClick={() => setSelected(null)}
                proOptions={{ hideAttribution: true }}>
                <Background color="#1d2b4a" gap={24} />
                <Controls showInteractive={false} />
                <MiniMap pannable zoomable maskColor="rgba(5,9,18,.7)" style={{ background: "#080e1c" }}
                  nodeColor={(n) => TYPE_COLOR[graph.data.nodes.find((x: any) => x.id === n.id)?.label] ?? "#555"} />
              </ReactFlow>
            )}
          </div>
          {graph.data && (
            <div className="text-xs text-slate-500">
              {graph.data.nodes.length} nodes, {graph.data.edges.length} relationships from Relate
              {graph.data.truncated ? " (truncated; filter or choose a center node)" : ""}.
            </div>
          )}
        </div>

        <Card title="Node details" right={selected && <button onClick={() => setSelected(null)} aria-label="Clear selection"><X size={14} /></button>}>
          {!selected && <div className="text-sm text-slate-400">Select a node to inspect its properties, relationships and risk.</div>}
          {selected && detail.loading && !d && <Spinner />}
          {detail.error && <ErrorBox message={detail.error} />}
          {d && (
            <div className="space-y-4 text-sm max-h-[70vh] overflow-y-auto pr-1">
              <div>
                <div className="text-[11px] uppercase tracking-wider" style={{ color: TYPE_COLOR[d.node.label] }}>{d.node.label}</div>
                <div className="text-lg font-semibold text-white">{d.node.name}</div>
                <div className="text-slate-400">{d.node.description}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn-ghost !py-1" onClick={() => { setCenter(d.node.id); }}>Explore {hops} hops</button>
              </div>
              {d.risk && (
                <div>
                  <div className="flex items-center justify-between"><span className="label">Risk</span><LevelBadge level={d.risk.level} /></div>
                  <div className="mt-2 space-y-2">
                    {d.risk.factors.map((f: any) => (
                      <div key={f.key} title={f.detail}>
                        <div className="flex justify-between text-xs"><span>{f.label}</span><span className="text-slate-500">{f.points}/{f.max_points}</span></div>
                        <Bar value={f.points} max={f.max_points} color={LEVEL_COLOR[d.risk.level]} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <div className="label mb-1">Properties</div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  {["category", "importance", "criticality", "documentation_status", "completeness", "last_verified", "source", "confidence", "synthetic"]
                    .filter((k) => d.node[k] !== undefined).map((k) => (
                      <Fragment key={k}><dt className="text-slate-500">{k}</dt><dd className="text-slate-200">{String(d.node[k])}</dd></Fragment>
                    ))}
                </dl>
              </div>
              <div>
                <div className="label mb-1">Relationships ({d.relationships.length})</div>
                <ul className="space-y-1">
                  {d.relationships.map((r: any, i: number) => (
                    <li key={i}>
                      <button className="text-left w-full hover:bg-white/5 rounded px-1 py-0.5" onClick={() => setSelected(r.other_id)}
                        title={r.properties.evidence ?? ""}>
                        <span className="text-xs text-slate-500">{r.direction === "out" ? "→" : "←"} {r.type}</span>{" "}
                        <span style={{ color: TYPE_COLOR[r.other_label] }}>{r.other_name}</span>
                        {!r.properties.verified && <span className="ml-1 text-[10px] text-warn-400">unverified</span>}
                        {r.properties.inferred && <span className="ml-1 text-[10px] text-slate-500">inferred</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function GraphExplorer({ params }: { params: Record<string, string> }) {
  return (
    <ReactFlowProvider>
      <Inner params={params} />
    </ReactFlowProvider>
  );
}
