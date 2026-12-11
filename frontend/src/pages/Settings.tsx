import { useState } from "react";
import { DatabaseZap } from "lucide-react";
import { api, useApi } from "../api";
import { Card, ErrorBox, PageHeader, Spinner, useToast } from "../ui";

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

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" subtitle="Database connection details and demo data controls." />
      {health.loading && !h && <Spinner />}
      {health.error && <ErrorBox message={health.error} onRetry={health.reload} />}
      {h && (
        <div className="space-y-4">
          <Card title="Relate database">
            <dl className="grid grid-cols-[160px_1fr] gap-y-2 text-sm">
              <dt className="text-slate-500">Engine</dt><dd>relate-db {h.relate_version} (embedded)</dd>
              <dt className="text-slate-500">Storage mode</dt><dd>{h.mode}</dd>
              <dt className="text-slate-500">Store path</dt><dd className="break-all font-mono text-xs">{h.path}</dd>
              <dt className="text-slate-500">Nodes</dt><dd>{h.counts.nodes}</dd>
              <dt className="text-slate-500">Relationships</dt><dd>{h.counts.relationships}</dd>
              <dt className="text-slate-500">Node labels</dt><dd className="text-xs">{h.node_labels.join(", ")}</dd>
              <dt className="text-slate-500">Relationship types</dt><dd className="text-xs">{h.relationship_types.join(", ")}</dd>
            </dl>
          </Card>
          <Card title="Demo data">
            <p className="text-sm text-slate-400">
              The Northstar Labs dataset is fictional and synthetic. Applying it is idempotent (it merges on stable IDs) and never deletes data you imported.
            </p>
            <button className="btn-primary mt-3" onClick={reseed} disabled={busy}><DatabaseZap size={14} /> {busy ? "Applying" : "Apply synthetic seed"}</button>
          </Card>
        </div>
      )}
    </div>
  );
}
