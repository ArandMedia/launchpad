"use client";

import { useEffect, useState } from "react";
import Link from "@/app/components/StableLink";
import { pollWhileVisible } from "@/lib/visible-poll";

type Connection = { lastSyncedAt: string | null };
const path = "/api/lifeos/apple-reminders";
const button = "min-h-11 rounded-lg border border-slate-600 px-3 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50";
const syncTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", timeZoneName: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function AppleRemindersSettings() {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch(path, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("Unable to load Apple Reminders settings.");
      const { connection } = await response.json();
      if (!controller.signal.aborted) {
        setConnection(connection);
        setLoaded(true);
        setError("");
      }
    }
    const refresh = () => void load().catch(() => {
      if (!controller.signal.aborted) setError("Unable to load Apple Reminders settings.");
    });
    refresh();
    const stop = pollWhileVisible(refresh, 30_000);
    return () => { controller.abort(); stop(); };
  }, []);

  async function update(method: "POST" | "DELETE") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(path, { method });
      if (!response.ok) throw new Error("Unable to update Apple Reminders settings.");
      const data = await response.json();
      setConnection(data.connection);
      setToken(data.token ?? "");
      if (method === "DELETE") setNotice("Apple Reminders disconnected.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update Apple Reminders settings.");
    } finally {
      setBusy(false);
    }
  }

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(token);
      setNotice("Sync key copied.");
    } catch {
      setNotice("Select the sync key below and copy it.");
    }
  }

  return <section className="mx-3 rounded-xl border border-slate-700 p-4 sm:mx-4" aria-labelledby="apple-reminders-heading">
    <h3 id="apple-reminders-heading" className="text-lg font-semibold">Apple Reminders</h3>
    <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">Browse Apple Reminders by list. Open reminders with a due date also appear in Calendar. The Mac app can sync all iCloud lists or a selection.</p>
    <p className="mt-2 text-sm text-slate-400" aria-live="polite">
      {!loaded ? "Checking connection…" : connection?.lastSyncedAt ? `Last synced ${syncTime.format(new Date(connection.lastSyncedAt))}` : connection ? "Waiting for the first sync" : "Disconnected"}
    </p>
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" disabled={busy || !loaded || Boolean(token)} className={button} onClick={() => void update("POST")}>{connection ? "Replace sync key" : "Create sync key"}</button>
      {connection && <button type="button" disabled={busy} className={button} onClick={() => void update("DELETE")}>Disconnect</button>}
      {connection?.lastSyncedAt && <Link href="/lifeos/reminders" className={`${button} inline-flex items-center`}>View Reminders</Link>}
    </div>
    {token && <div className="mt-3 space-y-2">
      <label className="block text-sm font-semibold" htmlFor="apple-reminder-key">Paste this key into LaunchPAD Reminders on your Mac</label>
      <div className="flex flex-wrap gap-2">
        <input id="apple-reminder-key" type="text" readOnly value={token} spellCheck={false} className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 text-base text-slate-100" onFocus={(event) => event.currentTarget.select()} />
        <button type="button" className={button} onClick={() => void copyKey()}>Copy key</button>
      </div>
    </div>}
    {error && <p className="mt-2 text-sm text-rose-300" role="alert">{error}</p>}
    {notice && <p className="mt-2 text-sm text-emerald-300" role="status">{notice}</p>}
  </section>;
}
