"use client";

import { useEffect, useState } from "react";
import { clientApi, clientErrorMessage } from "@/lib/client-api";
import type { HandoffItem, HandoffStatus } from "@/lib/exaptation-handoff";

const card = "min-w-0 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";
const button = "min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50";
const statusLabels: Record<HandoffStatus, string> = { queued: "Waiting for pickup", picked_up: "Picked up", worked: "Worked", flopped: "Flopped", dropped: "Dropped" };

export default function HandoffPanel({ refresh, thresholds, onChanged }: { refresh: number; thresholds: { minPriority: number; minConfidence: number; feedEnabled: boolean } | null; onChanged: () => void }) {
  const [items, setItems] = useState<HandoffItem[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  const load = () => clientApi<{ items: HandoffItem[] }>("/api/lifeos/exaptation/handoff").then((doc) => setItems(doc.items)).catch(() => undefined);
  useEffect(() => { load(); }, [refresh]);

  async function mark(id: string, status: HandoffStatus) {
    if (busy) return;
    setBusy(id);
    setError("");
    try {
      await clientApi("/api/lifeos/exaptation/handoff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "status", ids: [id], status }) });
      await load();
      onChanged();
    } catch (caught) {
      setError(clientErrorMessage(caught));
    } finally {
      setBusy("");
    }
  }

  async function copy(item: HandoffItem) {
    try {
      await navigator.clipboard.writeText(item.brief);
      setCopied(item.id);
      globalThis.setTimeout(() => setCopied(""), 2000);
    } catch {
      setCopied("");
    }
  }

  return <section className={card} aria-labelledby="handoff-heading">
    <h3 id="handoff-heading" className="text-lg font-semibold">Hand-off queue</h3>
    <p className="mt-1 text-sm text-slate-400">
      Finds that clear the high-potential bar{thresholds ? ` (priority ${thresholds.minPriority} and confidence ${thresholds.minConfidence} or higher)` : ""}, passed experiments, and anything you send by hand land here with a complete brief, ready to be built into a brand, a plan and software as drafts for your review. {thresholds?.feedEnabled ? "The protected feed is on." : "The protected feed for an outside agent is off until a feed token is set."}
    </p>
    {error && <p role="alert" className="mt-3 rounded-xl border border-red-500/60 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    {items.length === 0 && <p className="mt-3 text-sm text-slate-500">Nothing queued yet.</p>}
    <ul className="mt-3 space-y-3">
      {items.slice(0, 20).map((item) => <li key={item.id} className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold text-slate-100">{item.match.thing} to {item.match.targetField}</p>
            <p className="text-xs text-slate-400">{statusLabels[item.status]} · from {item.source} · priority {item.match.priority} · confidence {item.match.confidence}</p>
          </div>
          <button type="button" onClick={() => copy(item)} className={button}>{copied === item.id ? "Copied" : "Copy brief"}</button>
        </div>
        <p className="mt-1 text-slate-300">{item.match.proposedUse}</p>
        <details className="mt-2">
          <summary className="cursor-pointer text-violet-300">Read the brief</summary>
          <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 text-xs text-slate-300">{item.brief}</pre>
        </details>
        <div className="mt-2 flex flex-wrap gap-2">
          {(["worked", "flopped", "dropped"] as const).map((status) => <button key={status} type="button" disabled={Boolean(busy) || item.status === status} onClick={() => mark(item.id, status)} className={button}>Mark {statusLabels[status].toLowerCase()}</button>)}
        </div>
      </li>)}
    </ul>
    <p className="mt-3 text-xs text-slate-500">Marking a find worked or flopped teaches the engine; dropped teaches it nothing.</p>
  </section>;
}
