import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { api } from "../api";
import { PageHeader, Spinner, useToast } from "../ui";

type Msg = { role: "user" | "bot"; text: string; data?: any };

const STARTERS = [
  "Which systems depend on Alex?",
  "What knowledge has no backup owner?",
  "Which critical processes lack documentation?",
  "What could be affected if the payment-system maintainer leaves?",
  "Which knowledge assets should be preserved first?",
];

export default function Assistant() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const toast = useToast();

  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth" }), [msgs, busy]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setMsgs((m) => [...m, { role: "user", text: q }]);
    setText("");
    setBusy(true);
    try {
      const r = await api("/api/assistant/query", { body: { question: q } });
      setMsgs((m) => [...m, { role: "bot", text: r.answer, data: r }]);
    } catch (e: any) {
      toast(e.message, "err");
      setMsgs((m) => [...m, { role: "bot", text: `Error: ${e.message}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto flex flex-col h-[calc(100vh-7rem)]">
      <PageHeader title="AI Knowledge Assistant"
        subtitle="Every graph question runs parameterized Cypher against Relate first. Answers are composed only from the returned rows, with the supporting entities, paths and queries shown below each one." />
      <div className="flex-1 overflow-y-auto space-y-4 pr-1">
        {msgs.length === 0 && (
          <div className="glass p-4">
            <div className="text-sm text-slate-300 mb-3">Try a question:</div>
            <div className="flex flex-wrap gap-2">
              {STARTERS.map((s) => <button key={s} className="btn-ghost text-left" onClick={() => ask(s)}>{s}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`fade-in flex ${m.role === "user" ? "justify-end" : ""}`}>
            <div className={`max-w-[88%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap ${m.role === "user" ? "bg-cyan-500/15 border border-cyan-500/30" : "glass"}`}>
              {m.text}
              {m.data && (
                <div className="mt-3 space-y-2 text-xs">
                  {m.data.entities.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {m.data.entities.map((e: any) => <span key={e.id} className="border border-white/10 rounded px-1.5 text-slate-300" title={e.type}>{e.name}</span>)}
                    </div>
                  )}
                  {m.data.paths.length > 0 && (
                    <details>
                      <summary className="cursor-pointer text-slate-400">Supporting paths ({m.data.paths.length})</summary>
                      <ul className="mt-1 space-y-0.5 text-slate-400">
                        {m.data.paths.slice(0, 12).map((p: any, k: number) => (
                          <li key={k}>{p.names.map((n: string, j: number) => <span key={j}>{n}{j < p.types.length && <span className="text-cyan-400"> -[{p.types[j]}]→ </span>}</span>)}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {m.data.queries.length > 0 && (
                    <details>
                      <summary className="cursor-pointer text-slate-400">Cypher executed ({m.data.queries.length})</summary>
                      {m.data.queries.map((q: any, k: number) => (
                        <pre key={k} className="mt-1 text-cyan-300/80 whitespace-pre-wrap break-words">{q.cypher}{"\n"}params {JSON.stringify(q.params)} → {q.rows} row(s)</pre>
                      ))}
                    </details>
                  )}
                  {!m.data.found && m.data.suggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {m.data.suggestions.map((s: string) => <button key={s} className="btn-ghost !py-1 !text-xs" onClick={() => ask(s)}>{s}</button>)}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <Spinner label="Querying Relate" />}
        <div ref={end} />
      </div>
      <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
        <input className="input" placeholder="Ask about people, systems, risk or documentation" value={text} maxLength={500}
          onChange={(e) => setText(e.target.value)} aria-label="Question" />
        <button className="btn-primary" disabled={busy || !text.trim()}><Send size={14} /> Ask</button>
      </form>
    </div>
  );
}
