import { useState } from "react";
import { DatabaseZap, HardDrive } from "lucide-react";
import { api, useApi } from "../api";
import { Card, ErrorBox, PageHeader, Skeleton, useToast } from "../ui";

export default function SettingsPage() {
  const health = useApi<any>("/api/health");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const h = health.data;

  async function reseed() {
    setBusy(true);
    try {
      const r = await api("/api/admin/seed", { method: "POST", body: {} });
      toast(`Seed applied: ${r.created.nodes} node(s) and ${r.created.relationships} relationship(s) created.`);
      health.reload();
    } catch (e: any) {
      toast(e.message, "err");
    } finally {
      setBusy(false);
    }
  }

  const row = (k: string, v: React.ReactNode) => (
    <div className="flex gap-4 py-2.5 border-b border-white/[0.06] last:border-0 text-sm"><dt className="w-40 shrink-0 text-slate-500">{k}</dt><dd className="text-slate-200 min-w-0 break-words">{v}</dd></div>
  );

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" subtitle="Database connection details and demo data controls." />
      {health.loading && !h && <Skeleton className="h-64" />}
      {health.error && <ErrorBox message={health.error} onRetry={health.reload} />}
      {h && (
        <div className="space-y-5">
          <Card title={<span className="flex items-center gap-2"><HardDrive size={15} className="text-cyan-300" />Relate database</span>}>
            <dl>
              {row("Engine", `relate-db ${h.relate_version} (embedded)`)}
              {row("Storage mode", <span className="chip !text-cyan-300 !border-cyan-400/30">{h.mode}</span>)}
              {row("Store path", <code className="text-xs text-cyan-300/90">{h.path}</code>)}
              {row("Nodes", h.counts.nodes)}
              {row("Relationships", h.counts.relationships)}
              {row("Node labels", <div className="flex flex-wrap gap-1">{h.node_labels.map((l: string) => <span key={l} className="chip">{l}</span>)}</div>)}
              {row("Relationship types", <div className="flex flex-wrap gap-1">{h.relationship_types.map((l: string) => <span key={l} className="chip">{l}</span>)}</div>)}
            </dl>
          </Card>
          <Card title="Demo data" subtitle="Northstar Labs is fictional and synthetic">
            <p className="text-sm text-slate-400 leading-relaxed">
              Applying the seed is idempotent: it merges on stable IDs and never deletes data you imported.
            </p>
            <button className="btn-primary mt-4" onClick={reseed} disabled={busy}><DatabaseZap size={15} /> {busy ? "Applying" : "Apply synthetic seed"}</button>
          </Card>
        </div>
      )}
    </div>
  );
}
