"use client";

import Link from "@/app/components/StableLink";
import { sectionHref, splitHighlights, type OmnisSearchResult, type OmnisSectionSummary } from "@/lib/omnis-library";
import { useEffect, useMemo, useRef, useState } from "react";

export type LibraryHeading = { sectionCode: string; heading: string; level: number; anchor: string; page: number | null };
export type LibraryDetails = {
  title: string;
  version: string;
  adoptedOn: string;
  sourceName: string;
  entryCount: number;
  uploadedAt: string;
  sections: OmnisSectionSummary[];
  headings: LibraryHeading[];
};

const input = "w-full rounded-lg border border-slate-600 bg-slate-800 p-3 text-base text-slate-100 placeholder:text-slate-500 focus:border-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-300/40";
const button = "min-h-11 touch-manipulation rounded-lg px-4 py-2 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300 disabled:opacity-50";
const card = "rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";
const suggestions = ["capital allocation", "reserve", "decision tiers", "succession", "GrizzlyDrew", "\"S corporation\""];

function Highlighted({ text, ranges }: { text: string; ranges: [number, number][] }) {
  return <>{splitHighlights(text, ranges).map((part, index) => part.mark
    ? <mark key={index} className="rounded bg-amber-300/25 px-0.5 text-amber-100">{part.text}</mark>
    : <span key={index}>{part.text}</span>)}</>;
}

function restricted(classification: string) {
  return /restricted/i.test(classification);
}

function UploadControl({ hasLibrary }: { hasLibrary: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError(false); setMessage(`Loading ${file.name}…`);
    try {
      const text = await file.text();
      const isJson = /\.json$/i.test(file.name) || file.type.includes("json");
      const response = await fetch("/api/lifeos/omnis-library", {
        method: "PUT",
        headers: { "Content-Type": isJson ? "application/json" : "text/markdown", "X-File-Name": encodeURIComponent(file.name).slice(0, 200) },
        body: text,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(true); setMessage(data.error || "Upload failed. Try again."); return; }
      setMessage(`Loaded ${data.sections} sections and ${data.entries} headings. Refreshing…`);
      window.location.reload();
    } catch {
      setError(true); setMessage("Upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove() {
    if (!window.confirm("Remove the binder from LaunchPAD? You can upload it again any time.")) return;
    setBusy(true);
    const response = await fetch("/api/lifeos/omnis-library", { method: "DELETE" });
    if (response.ok) window.location.reload();
    else { setBusy(false); setError(true); setMessage("Couldn't remove the binder. Try again."); }
  }

  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className={`${button} ${hasLibrary ? "border border-slate-600 text-slate-200 hover:bg-slate-800" : "bg-violet-600 text-white hover:bg-violet-500"}`}>
        {hasLibrary ? "Replace binder" : "Upload binder"}
      </button>
      {hasLibrary && <button type="button" disabled={busy} onClick={remove} className={`${button} text-slate-400 hover:bg-slate-800 hover:text-rose-200`}>Remove</button>}
      <input ref={inputRef} type="file" accept=".json,.md,.markdown,.txt,application/json,text/markdown,text/plain" className="sr-only" onChange={(event) => upload(event.target.files?.[0])} aria-label="Binder file" />
    </div>
    <p role="status" className={`min-h-5 text-sm ${error ? "text-rose-300" : "text-slate-400"}`}>{message}</p>
  </div>;
}

export default function LibraryWorkspace({ library, initialQuery }: { library: LibraryDetails | null; initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<OmnisSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [searchedFor, setSearchedFor] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const headingsBySection = useMemo(() => {
    const map = new Map<string, LibraryHeading[]>();
    library?.headings.forEach((heading) => map.set(heading.sectionCode, [...(map.get(heading.sectionCode) ?? []), heading]));
    return map;
  }, [library]);

  useEffect(() => {
    const trimmed = query.trim();
    const url = new URL(window.location.href);
    if (trimmed) url.searchParams.set("q", trimmed); else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
    if (!library || !trimmed) { setResults([]); setTotal(0); setSearchedFor(""); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true); setFailed(false);
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/lifeos/omnis-library?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("search failed");
        const data = await response.json();
        setResults(data.results ?? []); setTotal(data.total ?? 0); setSearchedFor(trimmed);
      } catch (error) {
        if ((error as Error).name !== "AbortError") setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 220);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query, library]);

  if (!library) {
    return <section className={`${card} max-w-2xl space-y-3`}>
      <h3 className="text-xl font-semibold">Load the Operation OMNIS binder</h3>
      <p className="text-sm leading-6 text-slate-400">Upload the binder&apos;s search pack (the .json file made with the adopted binder) to make every section, heading and passage searchable here. A Markdown file also works: each <code className="text-slate-300">#</code> heading becomes a section and each <code className="text-slate-300">##</code> heading a searchable passage.</p>
      <p className="text-sm leading-6 text-slate-400">The binder is stored privately in LaunchPAD&apos;s database, visible only to you, and never added to the code repository.</p>
      <UploadControl hasLibrary={false} />
    </section>;
  }

  const searching = query.trim().length > 0;
  const updated = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }).format(new Date(library.uploadedAt));

  return <div className="space-y-4">
    <section className={card}>
      <label htmlFor="omnis-search" className="text-sm font-semibold text-slate-300">Search the binder</label>
      <input id="omnis-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try a word, a section number like 8.3, or a phrase in quotes" className={`${input} mt-2`} autoComplete="off" enterKeyHint="search" />
      {!searching && <div className="mt-3 flex flex-wrap gap-2" aria-label="Example searches">
        {suggestions.map((suggestion) => (
          <button key={suggestion} type="button" onClick={() => setQuery(suggestion)} className="min-h-9 rounded-full border border-slate-700 px-3 text-sm text-slate-300 hover:bg-slate-800">{suggestion}</button>
        ))}
      </div>}
      <p className="mt-3 text-xs text-slate-500">{library.title}{library.version ? ` · Version ${library.version}` : ""}{library.adoptedOn ? ` · adopted ${library.adoptedOn}` : ""} · {library.sections.length} sections · {library.entryCount} headings · loaded {updated}</p>
    </section>

    {searching && <section aria-live="polite" aria-busy={loading} className="space-y-3">
      <p className="px-1 text-sm text-slate-400">
        {failed ? "Search didn't finish. Check your connection and try again."
          : loading && searchedFor !== query.trim() ? "Searching…"
          : total === 0 ? `Nothing in the binder matches “${searchedFor}”. Try fewer or shorter words.`
          : `${total} ${total === 1 ? "match" : "matches"}${total > results.length ? `, showing the top ${results.length}` : ""}`}
      </p>
      <ol className="space-y-3">
        {results.map((result) => (
          <li key={`${result.sectionCode}-${result.anchor}`}>
            <Link href={sectionHref(result.sectionCode, result.anchor, searchedFor)} className={`${card} block hover:border-violet-400/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300`}>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-violet-300">{result.sectionCode === "R" || result.sectionCode === "A" ? result.sectionTitle : `Section ${result.sectionCode} · ${result.sectionTitle}`}{result.page ? ` · binder p. ${result.page}` : ""}</p>
              <h3 className="mt-1 text-lg font-semibold text-slate-100"><Highlighted text={result.heading} ranges={[]} /></h3>
              {result.snippet && <p className="mt-1 text-sm leading-6 text-slate-300"><Highlighted text={result.snippet} ranges={result.highlights} /></p>}
            </Link>
          </li>
        ))}
      </ol>
    </section>}

    {!searching && <section className="space-y-2">
      <h3 className="px-1 text-lg font-semibold">Binder directory</h3>
      <ul className="space-y-2">
        {library.sections.map((section) => {
          const headings = headingsBySection.get(section.code) ?? [];
          return <li key={section.code}>
            <details className="rounded-2xl border border-slate-700 bg-slate-900">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-slate-800/60">
                <span className="flex h-9 min-w-12 items-center justify-center rounded-lg bg-violet-950 px-2 text-sm font-bold text-violet-200">{section.code}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-slate-100">{section.title}</span>
                  <span className="block text-xs text-slate-400">{[section.status, section.startPage ? `binder p. ${section.startPage}` : "", `${headings.length} headings`].filter(Boolean).join(" · ")}</span>
                </span>
                {restricted(section.classification) && <span className="rounded-full border border-rose-400/40 px-2 py-0.5 text-xs text-rose-200">Restricted</span>}
              </summary>
              <div className="border-t border-slate-800 px-4 py-3">
                <Link href={sectionHref(section.code)} className="inline-flex min-h-11 items-center text-sm font-semibold text-violet-300 hover:text-violet-200">Read the whole section</Link>
                <ul className="mt-1 divide-y divide-slate-800">
                  {headings.map((heading) => (
                    <li key={heading.anchor}>
                      <Link href={sectionHref(section.code, heading.anchor)} className={`flex min-h-11 items-center justify-between gap-3 rounded-md px-1.5 text-sm hover:bg-slate-800 ${heading.level > 1 ? "pl-5 text-slate-400" : "text-slate-200"}`}>
                        <span className="min-w-0">{heading.heading}</span>
                        {heading.page && <span className="shrink-0 text-xs text-slate-500">p. {heading.page}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          </li>;
        })}
      </ul>
    </section>}

    <section className={`${card} space-y-2`}>
      <h3 className="font-semibold">Binder file</h3>
      <p className="text-sm text-slate-400">Loaded from {library.sourceName || "an uploaded file"}. Upload a new search pack after the binder changes to replace this one. The text is private to you and is not part of the code repository.</p>
      <UploadControl hasLibrary />
    </section>
  </div>;
}
