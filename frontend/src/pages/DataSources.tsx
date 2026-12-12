import { useRef, useState } from "react";
import { ArrowRight, Check, FileText, FileUp, Loader2, ShieldCheck, UploadCloud } from "lucide-react";
import { api, TYPE_COLOR, useApi } from "../api";
import { TypeIcon } from "../typeMeta";
import { Card, Empty, ErrorBox, PageHeader, Skeleton, useToast } from "../ui";
import type { Nav } from "../App";

function Stepper({ step }: { step: number }) {
  const steps = ["Upload", "Review", "Import"];
  return (
    <ol className="flex items-center gap-2 mb-6" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2" aria-current={i === step ? "step" : undefined}>
          <span className={`w-7 h-7 rounded-full grid place-items-center text-xs font-semibold border ${i < step ? "bg-emerald-400 border-emerald-400 text-ink-950" : i === step ? "border-cyan-400 text-cyan-300 bg-cyan-400/10" : "border-white/15 text-slate-500"}`}>
            {i < step ? <Check size={14} strokeWidth={3} /> : i + 1}
          </span>
          <span className={`text-sm ${i === step ? "text-white" : "text-slate-500"}`}>{s}</span>
          {i < steps.length - 1 && <span className="w-10 h-px bg-white/10 mx-1" />}
        </li>
      ))}
    </ol>
  );
}

export default function DataSources({ go }: { go: Nav }) {
  const samples = useApi<any>("/api/ingest/samples");
  const [preview, setPreview] = useState<any>(null);
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<any>(null);
  const [drag, setDrag] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const step = done ? 2 : preview ? 1 : 0;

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
          entities: preview.entities.filter((e: any) => e.status === "new" && used.has(e.id)).map((e: any) => ({ id: e.id, name: e.name, label: e.label })),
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

  const selectable = (preview?.relationships ?? []).filter((r: any) => r.valid && !r.already_in_graph);
  const toggle = (k: string) => setApproved((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const reset = () => { setPreview(null); setDone(null); setErr(null); };

  return (
    <div>
      <PageHeader eyebrow="Human in the loop" title="Data sources"
        subtitle="Upload Markdown, TXT or CSV. Relationships are extracted deterministically (no external AI), shown for review, and written to Relate only after you approve them." />
      <Stepper step={step} />

      {step === 0 && (
        <div className="grid lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3">
            <input ref={file} type="file" accept=".md,.markdown,.txt,.csv" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
            <div role="button" tabIndex={0} aria-label="Upload a file"
              onClick={() => file.current?.click()} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && file.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files?.[0]); }}
              className={`panel h-full min-h-[260px] border-dashed grid place-items-center text-center p-8 cursor-pointer transition ${drag ? "!border-cyan-400 bg-cyan-400/[0.06]" : "hover:border-white/25"}`}>
              <div>
                {busy ? <Loader2 className="mx-auto animate-spin text-cyan-400" size={30} /> : <UploadCloud className="mx-auto text-cyan-400" size={34} />}
                <div className="text-white font-medium mt-4">{busy ? "Extracting relationships..." : "Drop a file here, or click to browse"}</div>
                <div className="text-sm text-slate-400 mt-1">.md, .txt or .csv, up to 200 KB</div>
                <div className="text-xs text-slate-500 mt-5 max-w-sm mx-auto leading-relaxed">
                  Write sentences like <span className="text-slate-300">“Sofia Alvarez maintains the Billing Engine.”</span> or use CSV columns <span className="text-slate-300">source, relationship, target</span>.
                </div>
              </div>
            </div>
          </div>

          <Card title="Or try sample project data" subtitle="Structured example files" className="lg:col-span-2">
            {samples.loading && <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
            {samples.error && <ErrorBox message={samples.error} onRetry={samples.reload} />}
            <div className="space-y-2">
              {samples.data?.items.map((s: any) => (
                <button key={s.filename} disabled={busy} onClick={() => runPreview(s.filename, s.content)}
                  className="w-full panel panel-hover p-3 flex items-center gap-3 text-left">
                  <span className="w-9 h-9 rounded-lg bg-cyan-400/10 text-cyan-300 grid place-items-center"><FileText size={16} /></span>
                  <span className="flex-1 min-w-0"><span className="block text-sm text-slate-100">{s.title}</span><span className="block text-xs text-slate-500">{s.filename}</span></span>
                  <ArrowRight size={15} className="text-slate-500" />
                </button>
              ))}
            </div>
          </Card>
        </div>
      )}

      {err && step === 0 && <div className="mt-5"><ErrorBox message={err} /></div>}

      {step === 1 && preview && (
        <Card title={<span className="flex items-center gap-2"><FileText size={15} className="text-cyan-300" />{preview.filename}</span>}
          subtitle={`${preview.stats.relationships} relationships · ${preview.stats.entities} entities (${preview.stats.new_entities} new) · ${preview.stats.unmatched_sentences} line(s) without a recognised relationship`}
          right={<div className="flex gap-2">
            <button className="btn-ghost" onClick={reset}>Cancel</button>
            <button className="btn-primary" onClick={confirm} disabled={busy || approved.size === 0}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Import {approved.size} approved
            </button>
          </div>}>
          <div className="flex items-start gap-2 rounded-lg border border-warn-500/25 bg-warn-500/[0.07] p-3 text-xs text-warn-400 mb-4">
            <ShieldCheck size={14} className="mt-0.5 shrink-0" /> {preview.notice}
          </div>
          {preview.relationships.length === 0 ? <Empty title="Nothing extracted" hint="Rephrase as “X maintains Y” or use the CSV format." /> : (
            <>
              <div className="flex gap-2 mb-3 text-xs">
                <button className="btn-ghost !py-1" onClick={() => setApproved(new Set(selectable.map((r: any) => r.key)))}>Select all</button>
                <button className="btn-ghost !py-1" onClick={() => setApproved(new Set())}>Select none</button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="label text-left"><th className="py-2 w-10 font-medium">Approve</th><th className="font-medium">Source</th><th className="font-medium">Relationship</th><th className="font-medium">Target</th><th className="font-medium">Evidence</th><th className="font-medium">State</th></tr></thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {preview.relationships.map((r: any) => (
                      <tr key={r.key} className={!r.valid || r.already_in_graph ? "opacity-50" : ""}>
                        <td className="py-2.5"><input type="checkbox" className="w-4 h-4 accent-cyan-400" aria-label={`Approve ${r.source_name} ${r.type} ${r.target_name}`}
                          disabled={!r.valid || r.already_in_graph} checked={approved.has(r.key)} onChange={() => toggle(r.key)} /></td>
                        <td><span className="inline-flex items-center gap-1.5" style={{ color: TYPE_COLOR[r.source_label] }}><TypeIcon type={r.source_label} size={12} /><span className="text-slate-100">{r.source_name}</span></span></td>
                        <td><span className="chip !text-cyan-300 !border-cyan-400/30 !text-[10px]">{r.type.replace("_", " ")}</span></td>
                        <td><span className="inline-flex items-center gap-1.5" style={{ color: TYPE_COLOR[r.target_label] }}><TypeIcon type={r.target_label} size={12} /><span className="text-slate-100">{r.target_name}</span></span></td>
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
            </>
          )}
        </Card>
      )}

      {step === 2 && done && (
        <Card className="text-center py-4">
          <div className="mx-auto w-14 h-14 rounded-full bg-emerald-400/15 text-emerald-400 grid place-items-center mb-4"><Check size={28} strokeWidth={3} /></div>
          <h2 className="text-lg font-semibold text-white">Import complete</h2>
          <p className="text-sm text-slate-400 mt-2 max-w-md mx-auto">
            {done.nodes_created} new node(s), {done.relationships_created} new relationship(s), {done.relationships_already_present} already present.
            The graph now has {done.counts.nodes} nodes and {done.counts.relationships} relationships.
          </p>
          <div className="flex justify-center gap-2 mt-5">
            <button className="btn-primary" onClick={() => go("risk")}>See updated risk</button>
            <button className="btn-ghost" onClick={() => go("graph")}>Open graph</button>
            <button className="btn-ghost" onClick={reset}>Import another</button>
          </div>
        </Card>
      )}
    </div>
  );
}
