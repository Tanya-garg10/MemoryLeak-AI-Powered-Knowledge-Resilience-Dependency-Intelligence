import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { ArrowRight, Boxes, FlaskConical, Network, Server, ShieldAlert, Users, UserX } from "lucide-react";
import { LEVEL_COLOR, useApi } from "../api";
import { TypeIcon } from "../typeMeta";
import { Avatar, Bar, Card, CountUp, Disclaimer, Empty, ErrorBox, LevelBadge, PageHeader, Ring, Spinner } from "../ui";
import type { Nav } from "../App";

export default function Overview({ go }: { go: Nav }) {
  const { data, loading, error, reload } = useApi<any>("/api/dashboard");
  if (loading && !data) return <Spinner label="Querying Relate" />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  const k = data.kpis;
  const cov = data.coverage;
  const covColor = cov.percent >= 70 ? "#34d399" : cov.percent >= 40 ? "#fbbf24" : "#fb923c";
  const dist = Object.entries(data.risk_distribution).map(([name, value]) => ({ name, value: value as number }));
  const maxSole = Math.max(1, ...data.key_people.map((p: any) => p.count));

  const kpis = [
    { label: "Knowledge assets", value: k.knowledge_assets, icon: Boxes, tint: "#a78bfa", hint: "KnowledgeAsset nodes in the graph", to: () => go("risk", { type: "KnowledgeAsset" }) },
    { label: "People mapped", value: k.people_mapped, icon: Users, tint: "#22d3ee", hint: "Person nodes", to: () => go("graph", { types: "Person" }) },
    { label: "Critical systems", value: k.critical_systems, icon: Server, tint: "#f59e0b", hint: "Systems with criticality 4 or 5", to: () => go("risk", { type: "System" }) },
    { label: "Assets without backup", value: k.uncovered_assets, icon: UserX, tint: "#fb923c", warn: true, hint: "Knowledge assets with at most one verified holder", to: () => go("risk", { type: "KnowledgeAsset" }) },
    { label: "Critical risks", value: k.critical_risks, icon: ShieldAlert, tint: "#f87171", warn: true, hint: "Items rated Critical", to: () => go("risk", { level: "Critical" }) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Northstar Labs (synthetic)" title="Knowledge resilience overview"
        subtitle="Where critical organizational knowledge is concentrated, computed live from the Relate graph." />

      {/* Hero */}
      <section className="panel rise overflow-hidden relative">
        <div className="absolute inset-0 pointer-events-none" style={{ background: "radial-gradient(600px 220px at 12% 0%, rgba(34,211,238,.12), transparent 70%)" }} />
        <div className="relative p-6 flex flex-wrap items-center gap-8">
          <Ring value={cov.percent} color={covColor} size={150} label={`${cov.percent}%`} sub="Covered" />
          <div className="flex-1 min-w-[260px]">
            <div className="label">Knowledge coverage</div>
            <h2 className="text-xl font-semibold text-white mt-1 leading-snug">
              {cov.single_holder + cov.no_holder} of {cov.total} knowledge items rely on a single person or have no verified holder.
            </h2>
            <p className="text-sm text-slate-400 mt-2 max-w-xl">
              Coverage is the share of items with at least two verified holders.{" "}
              {cov.no_holder > 0 && <span className="text-warn-400">{cov.no_holder} item(s) have no verified holder at all.</span>}
            </p>
            <div className="flex flex-wrap gap-2 mt-4">
              <button className="btn-primary" onClick={() => go("sim")}><FlaskConical size={15} /> Run a loss simulation</button>
              <button className="btn-ghost" onClick={() => go("graph")}><Network size={15} /> Explore the graph</button>
              <button className="btn-ghost" onClick={() => go("recovery")}>Recovery plan <ArrowRight size={14} /></button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
            {dist.map((d) => (
              <button key={d.name} onClick={() => go("risk", { level: d.name })}
                className="rounded-xl border border-white/10 hover:border-white/25 px-4 py-2.5 text-left transition min-w-[110px]">
                <div className="text-2xl font-semibold" style={{ color: LEVEL_COLOR[d.name] }}><CountUp value={d.value} /></div>
                <div className="text-[11px] text-slate-500">{d.name}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {kpis.map((c, i) => (
          <button key={c.label} onClick={c.to} title={c.hint} style={{ animationDelay: `${i * 50}ms` }}
            className="panel panel-hover rise p-4 text-left">
            <div className="flex items-center justify-between">
              <span className="label">{c.label}</span>
              <span className="w-7 h-7 rounded-lg grid place-items-center" style={{ background: `${c.tint}1f`, color: c.tint }}><c.icon size={14} /></span>
            </div>
            <div className={`text-3xl font-semibold mt-3 ${c.warn ? "text-warn-400" : "text-white"}`}><CountUp value={c.value} /></div>
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <Card title="Key-person concentration" subtitle="People who are the only verified holder of knowledge items"
          className="lg:col-span-1">
          {data.key_people.length === 0 ? <Empty title="No single-holder items" /> : (
            <ul className="space-y-4">
              {data.key_people.map((p: any) => (
                <li key={p.id}>
                  <button className="w-full flex items-center gap-3 text-left group" onClick={() => go("sim", { person: p.id })}
                    title={`Simulate ${p.name} becoming unavailable`}>
                    <Avatar name={p.name} />
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-100 group-hover:text-cyan-300 truncate">{p.name}</span>
                        <span className="text-slate-400 tabular-nums">{p.count} item{p.count > 1 ? "s" : ""}</span>
                      </div>
                      <div className="mt-1.5"><Bar value={p.count} max={maxSole} color={p.count >= 4 ? "#fb923c" : "#22d3ee"} /></div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Highest-risk items" className="lg:col-span-2"
          right={<button className="btn-ghost !py-1 !text-xs" onClick={() => go("risk")}>All risks <ArrowRight size={13} /></button>}>
          <div className="divide-y divide-white/[0.06] -my-2">
            {data.top_risks.map((r: any) => (
              <button key={r.id} onClick={() => go("graph", { center: r.id })}
                className="w-full text-left py-3 flex items-center gap-3 hover:bg-white/[0.03] rounded-lg px-2 -mx-2 transition">
                <span className="w-8 h-8 rounded-lg bg-white/5 grid place-items-center text-slate-300"><TypeIcon type={r.type} /></span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-slate-100 truncate">{r.name}</div>
                  <div className="text-xs text-slate-500 truncate">
                    {r.holder_count === 0 ? "No verified holder" : r.holders.map((h: any) => h.pname).join(", ")} · docs {Math.round(r.doc_coverage * 100)}%
                  </div>
                </div>
                <div className="w-16 hidden sm:block"><Bar value={r.score} max={83} color={LEVEL_COLOR[r.level]} /></div>
                <span className="text-xs text-slate-400 tabular-nums w-6 text-right">{r.score}</span>
                <LevelBadge level={r.level} />
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <Card title="Risk distribution" className="lg:col-span-1">
          <div className="h-48 relative">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={dist} dataKey="value" innerRadius={52} outerRadius={78} paddingAngle={3} stroke="none" isAnimationActive={false}>
                  {dist.map((d) => <Cell key={d.name} fill={LEVEL_COLOR[d.name]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: "#0c1426", border: "1px solid rgba(255,255,255,.1)", borderRadius: 10, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 grid place-items-center pointer-events-none">
              <div className="text-center"><div className="text-2xl font-semibold text-white">{cov.total}</div><div className="text-[10px] text-slate-500 uppercase tracking-wider">items</div></div>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 justify-center text-xs text-slate-400">
            {dist.map((d) => <span key={d.name} className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full" style={{ background: LEVEL_COLOR[d.name] }} />{d.name} {d.value}</span>)}
          </div>
        </Card>

        <Card title="Riskiest dependencies" subtitle="Who depends on high-risk knowledge" className="lg:col-span-1">
          {data.highest_risk_dependencies.length === 0 ? <Empty title="No risky dependencies" /> : (
            <ul className="space-y-3">
              {data.highest_risk_dependencies.slice(0, 6).map((d: any, i: number) => (
                <li key={i} className="text-sm flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-slate-100 truncate">{d.xname}</div>
                    <div className="text-[11px] text-slate-500 truncate">{d.rel.replace("_", " ").toLowerCase()} {d.sname}</div>
                  </div>
                  <LevelBadge level={d.risk_level} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Recent graph activity" className="lg:col-span-1">
          {data.recent_activity.length === 0 ? <Empty title="No activity yet" hint="Import data in Data Sources." /> : (
            <ol className="relative border-l border-white/10 ml-1.5 space-y-4">
              {data.recent_activity.map((e: any) => (
                <li key={e.id} className="pl-4 relative">
                  <span className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-cyan-400" />
                  <div className="text-sm text-slate-200">{e.summary}</div>
                  <div className="text-[11px] text-slate-500">{e.ts?.replace("T", " ").slice(0, 16)}</div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
      <Disclaimer text={data.disclaimer} />
    </div>
  );
}
