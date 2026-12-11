import { useRef, useState } from "react";
import { FileUp, Check } from "lucide-react";
import { api, TYPE_COLOR, useApi } from "../api";
import { Card, Empty, ErrorBox, PageHeader, Spinner, useToast } from "../ui";
import type { Nav } from "../App";

export default function DataSources({ go }: { go: Nav }) {
  const samples = useApi<any>("/api/ingest/samples");
  const [preview, setPreview] = useState<any>(null);
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<any>(null);
  const file = useRef<HTMLInputElement>(null);
  const toast = useToast();

  async function runPreview(filename: string, content: string) {
    setBusy(true);
    setErr(null);
    setDone(null);
    try {
      const p = await api("/api/ingest/preview", { body: { filename, content } });
      setPreview(p);
      setApproved(new Set(p.relationships.filter((r: any) => r.valid && !r.already_in_graph).map((r: any) => r.key)));
      if (p.relationships.length === 0) toast("No relationships could be extracted from this file.", "err");
    } catch (e: any) {
      setPreview(null);
      setErr(e.message);
      toast(e.message, "err");
    } finally {
      setBusy(false);
    }
  }

  function onFile(f?: File | null) {
    if (!f) return;
    if (f.size > 200_000) return toast("File too large (limit 200 KB).", "err");
    const reader = new FileReader();
    reader.onload = () => runPreview(f.name, String(reader.result));
    reader.onerror = () => toast("Could not read the file.", "err");
    reader.readAsText(f);
  }

  async function confirm() {
    const rels = preview.relationships.filter((r: any) => approved.has(r.key));
    const used = new Set(rels.flatMap((r: any) => [r.source_id, r.target_id]));
    setBusy(true);
    try {
      const res = await api("/api/ingest/confirm", {
        body: {
          filename: preview.filename,
          entities: preview.entities.filter((e: any) => e.status === "new" && used.has(e.id))
            .map((e: any) => ({ id: e.id, name: e.name, label: e.label })),
          relationships: rels.map((r: any) => ({
            source_id: r.source_id, source_label: r.source_label, type: r.type,
            target_id: r.target_id, target_label: r.target_label, evidence: r.evidence,
          })),
        },
      });
      setDone(res);
      setPreview(null);
      toast(`Imported ${res.relationships_created} new relationship(s).`);
    } catch (e: any) {
      toast(e.message, "err");
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const toggle = (k: string) => setApproved((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });

  return (
    <div>
      <PageHeader title="Data Sources"
        subtitle="Upload Markdown, TXT or CSV. Relationships are extracted deterministically (no external AI needed), shown for review, and written to Relate only after you approve them." />
      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="Upload a file" className="lg:col-span-1">
          <input ref={file} type="file" accept=".md,.markdown,.txt,.csv" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          <button className="btn-primary w-full justify-center" onClick={() => file.current?.click()} disabled={busy}><FileUp size={14} /> Choose .md, .txt or .csv</button>
          <p className="text-xs text-slate-500 mt-3">Sentences like “Sofia Alvarez maintains the Billing Engine.” or CSV rows with source, relationship, target columns.</p>
        </Card>
        <Card title="Sample project data" className="lg:col-span-2">
          {samples.loading && <Spinner />}
          {samples.error && <ErrorBox message={samples.error} onRetry={samples.reload} />}
          <div className="space-y-2">
            {samples.data?.items.map((s: any) => (
              <div key={s.filename} className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-slate-100">{s.title}</div>
                  <div className="text-xs text-slate-500">{s.filename}</div>
                </div>
                <button className="btn-ghost" disabled={busy} onClick={() => runPreview(s.filename, s.content)}>Preview</button>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {busy && !preview && <Spinner label="Working" />}
      {err && <ErrorBox message={err} />}
      {done && (
        <Card title="Import complete">
          <div className="text-sm text-slate-300">
            {done.nodes_created} new node(s), {done.relationships_created} new relationship(s), {done.relationships_already_present} already present.
            Graph now has {done.counts.nodes} nodes and {done.counts.relationships} relationships.
          </div>
          <div className="flex gap-2 mt-3">
            <button className="btn-ghost" onClick={() => go("risk")}>See updated risk</button>
            <button className="btn-ghost" onClick={() => go("graph")}>Open graph</button>
          </div>
        </Card>
      )}

      {preview && (
        <Card title={`Preview: ${preview.filename}`}
          right={<button className="btn-primary" onClick={confirm} disabled={busy || approved.size === 0}><Check size={14} /> Import {approved.size} approved</button>}>
          <p className="text-xs text-warn-400 mb-3">{preview.notice}</p>
          <div className="text-xs text-slate-500 mb-3">
            {preview.stats.relationships} relationships, {preview.stats.entities} entities ({preview.stats.new_entities} new), {preview.stats.unmatched_sentences} line(s) without a recognised relationship.
          </div>
          {preview.relationships.length === 0 ? <Empty title="Nothing extracted" hint="Rephrase as “X maintains Y” or use the CSV format." /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="label text-left"><th className="py-2 w-10">OK</th><th>Source</th><th>Relationship</th><th>Target</th><th>Evidence</th><th>State</th></tr></thead>
                <tbody className="divide-y divide-white/5">
                  {preview.relationships.map((r: any) => (
                    <tr key={r.key} className={!r.valid ? "opacity-50" : ""}>
                      <td className="py-2"><input type="checkbox" aria-label={`Approve ${r.source_name} ${r.type} ${r.target_name}`} disabled={!r.valid} checked={approved.has(r.key)} onChange={() => toggle(r.key)} /></td>
                      <td><span style={{ color: TYPE_COLOR[r.source_label] }}>{r.source_name}</span> <span className="text-[10px] text-slate-500">{r.source_label}</span></td>
                      <td className="text-cyan-300 text-xs">{r.type}</td>
                      <td><span style={{ color: TYPE_COLOR[r.target_label] }}>{r.target_name}</span> <span className="text-[10px] text-slate-500">{r.target_label}</span></td>
                      <td className="text-xs text-slate-400 max-w-xs truncate" title={r.evidence}>{r.evidence}</td>
                      <td className="text-xs">
                        {!r.valid ? <span className="text-red-300" title={r.warning}>invalid</span>
                          : r.already_in_graph ? <span className="text-slate-500">already in graph</span>
                          : <span className="text-warn-400">inferred</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
