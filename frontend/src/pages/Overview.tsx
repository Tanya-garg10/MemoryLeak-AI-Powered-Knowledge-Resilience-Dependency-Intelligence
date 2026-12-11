import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, Boxes, Server, ShieldAlert, Users, UserX } from "lucide-react";
import { LEVEL_COLOR, useApi } from "../api";
import { Card, Disclaimer, Empty, ErrorBox, LevelBadge, PageHeader, Spinner } from "../ui";
import type { Nav } from "../App";

export default function Overview({ go }: { go: Nav }) {
  const { data, loading, error, reload } = useApi<any>("/api/dashboard");
  if (loading && !data) return <Spinner label="Querying Relate" />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;
  const k = data.kpis;
  const kpis = [
    { label: "Knowledge assets", value: k.knowledge_assets, icon: Boxes, hint: "KnowledgeAsset nodes in the graph" },
    { label: "People mapped", value: k.people_mapped, icon: Users, hint: "Person nodes" },
    { label: "Critical systems", value: k.critical_systems, icon: Server, hint: "Systems with criticality 4 or 5" },
    { label: "Assets without backup", value: k.uncovered_assets, icon: UserX, hint: "Knowledge assets with at most one verified holder", warn: true },
    { label: "Critical risks", value: k.critical_risks, icon: ShieldAlert, hint: "Items rated Critical by the rule-based analyzer", warn: true },
  ];
  const dist = Object.entries(data.risk_distribution).map(([name, value]) => ({ name, value: value as number }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Overview"
        subtitle="Where critical organizational knowledge is concentrated, computed live from the Relate graph. Demo data is synthetic (Northstar Labs)."
      />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {kpis.map((c) => (
          <div key={c.label} className="glass p-4 fade-in" title={c.hint}>
            <div className="flex items-center justify-between text-slate-400">
              <span className="label">{c.label}</span>
              <c.icon size={15} className={c.warn ? "text-warn-400" : "text-cyan-400"} />
            </div>
            <div className={`text-3xl font-semibold mt-2 ${c.warn ? "text-warn-400" : "text-white"}`}>{c.value}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card title="Knowledge risk overview" className="lg:col-span-1">
          <div className="h-52">
            <ResponsiveContainer>
              <BarChart data={dist}>
                <XAxis dataKey="name" stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} width={24} />
                <Tooltip cursor={{ fill: "rgba(255,255,255,.04)" }} contentStyle={{ background: "#0d1628", border: "1px solid rgba(255,255,255,.1)", borderRadius: 8 }} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {dist.map((d) => <Cell key={d.name} fill={LEVEL_COLOR[d.name]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="text-xs text-slate-500 mt-2">
            Graph: {data.totals.nodes} nodes, {data.totals.relationships} relationships.
          </div>
        </Card>

        <Card title="Highest-risk items" className="lg:col-span-2"
          right={<button className="btn-ghost !py-1" onClick={() => go("risk")}>All risks <ArrowRight size={14} /></button>}>
          <div className="divide-y divide-white/5">
            {data.top_risks.map((r: any) => (
              <button key={r.id} onClick={() => go("graph", { center: r.id })}
                className="w-full text-left py-2 flex items-center gap-3 hover:bg-white/5 rounded px-2 -mx-2">
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-slate-100 truncate">{r.name}</div>
                  <div className="text-xs text-slate-500 truncate">
                    {r.type} · {r.holder_count} verified holder{r.holder_count === 1 ? "" : "s"}
                    {r.holders[0] ? ` (${r.holders.map((h: any) => h.pname).join(", ")})` : ""} · docs {Math.round(r.doc_coverage * 100)}%
                  </div>
                </div>
                <span className="text-xs text-slate-400 tabular-nums">{r.score}</span>
                <LevelBadge level={r.level} />
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Highest-risk dependencies">
          {data.highest_risk_dependencies.length === 0 ? <Empty title="No risky dependencies" /> : (
            <div className="divide-y divide-white/5">
              {data.highest_risk_dependencies.map((d: any, i: number) => (
                <div key={i} className="py-2 text-sm flex items-center gap-2">
                  <span className="text-slate-100">{d.xname}</span>
                  <span className="text-[10px] text-slate-500 border border-white/10 rounded px-1">{d.rel}</span>
                  <span className="text-slate-300 flex-1 truncate">{d.sname}</span>
                  <LevelBadge level={d.risk_level} />
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card title="Recent graph activity">
          {data.recent_activity.length === 0 ? <Empty title="No activity yet" hint="Import data in Data Sources." /> : (
            <ul className="space-y-2">
              {data.recent_activity.map((e: any) => (
                <li key={e.id} className="text-sm flex gap-3">
                  <span className="text-xs text-slate-500 w-36 shrink-0">{e.ts?.replace("T", " ").slice(0, 16)}</span>
                  <span className="text-slate-300">{e.summary}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Disclaimer text={data.disclaimer} />
    </div>
  );
}
