"use client";

import { useState } from "react";

export default function InterestButton({ slug, label }: { slug: string; label: string }) {
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  async function press() {
    if (state !== "idle") return;
    setState("sending");
    try {
      const response = await fetch(`/api/e/${encodeURIComponent(slug)}`, { method: "POST" });
      setState(response.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  }
  return <div className="mt-4">
    <button type="button" onClick={press} disabled={state !== "idle"} className="min-h-11 rounded-lg bg-violet-500 px-5 font-semibold text-white hover:bg-violet-400 disabled:opacity-70">
      {state === "done" ? "Thanks, counted" : state === "sending" ? "Sending…" : label}
    </button>
    {state === "error" && <p role="alert" className="mt-2 text-sm text-rose-300">That didn't go through. Please try again later.</p>}
  </div>;
}
