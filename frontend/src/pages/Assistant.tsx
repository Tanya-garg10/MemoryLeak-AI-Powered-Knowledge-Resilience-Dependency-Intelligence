import { useEffect, useRef, useState } from "react";
import { Bot, Database, Network, Send, Sparkles, Trash2 } from "lucide-react";
import { api, TYPE_COLOR } from "../api";
import { TypeIcon } from "../typeMeta";
import { PageHeader, useToast } from "../ui";
import type { Nav } from "../App";

type Msg = { role: "user" | "bot"; text: string; data?: any };

const STARTERS = [
  "Which systems depend on Alex?",
  "What knowledge has no backup owner?",
  "Which critical processes lack documentation?",
  "What could be affected if the payment-system maintainer leaves?",
  "Which knowledge assets should be preserved first?",
];

export default function Assistant({ go }: { go: Nav }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const toast = useToast();

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, busy]);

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
      setMsgs((m) => [...m, { role: "bot", text: `I could not reach the graph: ${e.message}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto flex flex-col" style={{ minHeight: "calc(100vh - 8.5rem)" }}>
      <PageHeader eyebrow="Grounded in Relate" title="AI knowledge assistant"
        subtitle="Each question runs parameterized Cypher first. Answers are built only from the returned rows, with the entities, paths and queries shown underneath."
        right={msgs.length > 0 && <button className="btn-ghost" onClick={() => setMsgs([])}><Trash2 size={14} /> Clear chat</button>} />

      <div className="flex-1 space-y-5 pb-4">
        {msgs.length === 0 && (
          <div className="panel p-6 text-center rise">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-400/25 to-violet-500/20 border border-cyan-400/30 grid place-items-center mb-4">
              <Sparkles size={20} className="text-cyan-300" />
            </div>
            <div className="text-white font-medium">Ask about who holds knowledge, and what breaks without them</div>
            <div className="text-sm text-slate-400 mt-1">Pick a question to start:</div>
            <div className="flex flex-wrap gap-2 justify-center mt-5">
              {STARTERS.map((s) => <button key={s} className="btn-ghost !text-xs" onClick={() => ask(s)}>{s}</button>)}
            </div>
          </div>
        )}

        {msgs.map((m, i) => (
          <div key={i} className={`flex gap-3 rise ${m.role === "user" ? "flex-row-reverse" : ""}`}>
            <div className={`w-8 h-8 rounded-full grid place-items-center shrink-0 text-xs font-semibold ${m.role === "user" ? "bg-violet-400 text-ink-950" : "bg-cyan-400/15 text-cyan-300 border border-cyan-400/30"}`}>
              {m.role === "user" ? "You" : <Bot size={15} />}
            </div>
            <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${m.role === "user" ? "bg-cyan-400/10 border border-cyan-400/25" : "panel"}`}>
              {m.text}
              {m.data && (
                <div className="mt-3 space-y-3 text-xs whitespace-normal">
                  {m.data.entities.length > 0 && (
                    <div>
                      <div className="label mb-1.5">Supporting entities</div>
                      <div className="flex flex-wrap gap-1.5">
                        {m.data.entities.map((e: any) => (
                          <button key={e.id} onClick={() => go("graph", { center: e.id })} title="Open in graph"
                            className="chip hover:border-cyan-400/50 hover:text-white transition">
                            <span style={{ color: TYPE_COLOR[e.type] }}><TypeIcon type={e.type} size={11} /></span>{e.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {m.data.paths.length > 0 && (
                    <details className="group">
                      <summary className="cursor-pointer text-slate-400 hover:text-slate-200 flex items-center gap-1.5"><Network size={12} /> Supporting paths ({m.data.paths.length})</summary>
                      <ul className="mt-2 space-y-1 text-slate-400">
                        {m.data.paths.slice(0, 12).map((p: any, k: number) => (
                          <li key={k}>{p.names.map((n: string, j: number) => <span key={j}>{n}{j < p.types.length && <span className="text-cyan-400"> -[{p.types[j]}]→ </span>}</span>)}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {m.data.queries.length > 0 && (
                    <details>
                      <summary className="cursor-pointer text-slate-400 hover:text-slate-200 flex items-center gap-1.5"><Database size={12} /> Cypher executed ({m.data.queries.length})</summary>
                      {m.data.queries.map((q: any, k: number) => (
                        <pre key={k} className="mt-2 text-cyan-300/80 whitespace-pre-wrap break-words bg-ink-900 rounded-lg p-2.5">{q.cypher}{"\n"}-- params {JSON.stringify(q.params)} → {q.rows} row(s)</pre>
                      ))}
                    </details>
                  )}
                  {!m.data.found && m.data.suggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {m.data.suggestions.map((s: string) => <button key={s} className="btn-ghost !py-1 !text-xs" onClick={() => ask(s)}>{s}</button>)}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex gap-3 rise">
            <div className="w-8 h-8 rounded-full grid place-items-center bg-cyan-400/15 text-cyan-300 border border-cyan-400/30"><Bot size={15} /></div>
            <div className="panel px-4 py-3 flex items-center gap-2 text-sm text-slate-400">
              <span className="typing flex gap-1"><span className="w-1.5 h-1.5 rounded-full bg-cyan-400" /><span className="w-1.5 h-1.5 rounded-full bg-cyan-400" /><span className="w-1.5 h-1.5 rounded-full bg-cyan-400" /></span>
              Querying Relate
            </div>
          </div>
        )}
        <div ref={end} />
      </div>

      <form className="sticky bottom-0 pt-3 pb-1 bg-gradient-to-t from-ink-950 via-ink-950 to-transparent flex gap-2"
        onSubmit={(e) => { e.preventDefault(); ask(text); }}>
        <input className="input !py-3 !rounded-xl" placeholder="Ask about people, systems, risk or documentation" value={text} maxLength={500}
          onChange={(e) => setText(e.target.value)} aria-label="Question" />
        <button className="btn-primary !px-5 !rounded-xl" disabled={busy || !text.trim()}><Send size={15} /> Ask</button>
      </form>
    </div>
  );
}
