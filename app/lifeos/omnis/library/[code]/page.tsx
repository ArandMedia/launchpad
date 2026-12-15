import { notFound } from "next/navigation";
import Link from "@/app/components/StableLink";
import { db } from "@/lib/db";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { highlightRanges, parseQuery, sectionCodeIsValid, sectionHref, splitHighlights, type OmnisSectionSummary, type ParsedQuery } from "@/lib/omnis-library";
import OmnisTabs from "../../omnis-tabs";

export const dynamic = "force-dynamic";

function Marked({ text, query }: { text: string; query: ParsedQuery | null }) {
  if (!query) return <>{text}</>;
  return <>{splitHighlights(text, highlightRanges(text, query)).map((part, index) => part.mark
    ? <mark key={index} className="rounded bg-amber-300/25 px-0.5 text-amber-100">{part.text}</mark>
    : <span key={index}>{part.text}</span>)}</>;
}

// Renders an entry's text: lines that start with "- " become list items,
// everything else a paragraph.
function Body({ text, query }: { text: string; query: ParsedQuery | null }) {
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n").map((item) => item.trim()).filter(Boolean)) {
    const list = line.startsWith("- ");
    const last = blocks[blocks.length - 1];
    if (last && last.list && list) last.lines.push(line.slice(2));
    else blocks.push({ list, lines: [list ? line.slice(2) : line] });
  }
  return <>{blocks.map((block, index) => block.list
    ? <ul key={index} className="my-2 list-disc space-y-1 pl-5">{block.lines.map((line, i) => <li key={i}><Marked text={line} query={query} /></li>)}</ul>
    : <p key={index} className="my-2"><Marked text={block.lines[0]} query={query} /></p>)}</>;
}

export default async function OmnisSectionPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ q?: string }> }) {
  const rawCode = (await params).code;
  let code = rawCode;
  try { code = decodeURIComponent(rawCode); } catch { notFound(); }
  const rawQuery = ((await searchParams).q ?? "").slice(0, 200);
  const ownerId = await lifeOSOwner();
  if (!ownerId || !sectionCodeIsValid(code)) notFound();

  const [library, entries] = await Promise.all([
    db.omnisLibrary.findUnique({ where: { ownerId }, select: { sections: true, title: true } }),
    db.omnisLibraryEntry.findMany({ where: { ownerId, sectionCode: code }, orderBy: { order: "asc" } }),
  ]);
  const sections = (library?.sections ?? []) as unknown as OmnisSectionSummary[];
  const index = sections.findIndex((section) => section.code === code);
  if (!library || index < 0) notFound();
  const section = sections[index];
  const previous = sections[index - 1];
  const next = sections[index + 1];
  const parsed = parseQuery(rawQuery);
  const query = parsed.terms.length || parsed.phrases.length ? parsed : null;
  const backHref = `/lifeos/omnis/library${rawQuery.trim() ? `?q=${encodeURIComponent(rawQuery.trim())}` : ""}`;

  return <>
    <OmnisTabs current="library" />
    <article className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-6">
      <Link href={backHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-violet-300 hover:text-violet-200">{rawQuery.trim() ? "← Back to results" : "← Binder directory"}</Link>
      <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-violet-300">{library.title} · {code === "A" ? "Appendix" : code === "R" ? "Reference" : `Section ${code}`}</p>
      <h2 className="mt-1 text-2xl font-bold sm:text-3xl">{section.title}</h2>
      <p className="mt-1 text-sm text-slate-400">{[section.status, section.startPage ? `begins on binder page ${section.startPage}` : ""].filter(Boolean).join(" · ")}</p>
      {/restricted/i.test(section.classification) && <p className="mt-3 rounded-lg border border-rose-400/40 bg-rose-950/30 p-3 text-sm text-rose-100">{section.classification}. Keep this section to the founder and the people the binder authorizes.</p>}

      {entries.length > 3 && <nav aria-label="In this section" className="mt-5 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">In this section</p>
        <ul className="mt-1 grid gap-x-4 sm:grid-cols-2">
          {entries.map((entry) => <li key={entry.id}><a href={`#${entry.anchor}`} className={`flex min-h-10 items-center text-sm hover:text-violet-200 ${entry.level > 1 ? "pl-4 text-slate-400" : "text-slate-200"}`}>{entry.heading}</a></li>)}
        </ul>
      </nav>}

      <div className="mt-4 text-[15px] leading-7 text-slate-200">
        {entries.map((entry) => (
          <section key={entry.id} id={entry.anchor} className="scroll-mt-6 border-t border-slate-800 pt-4 first:border-t-0 target:rounded-lg target:bg-violet-950/30 target:px-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              {entry.level > 1
                ? <h4 className="text-base font-semibold text-slate-100"><Marked text={entry.heading} query={query} /></h4>
                : <h3 className="text-lg font-semibold text-slate-100"><Marked text={entry.heading} query={query} /></h3>}
              {entry.page && <span className="text-xs text-slate-500">binder p. {entry.page}</span>}
            </div>
            <Body text={entry.text} query={query} />
          </section>
        ))}
      </div>

      <nav aria-label="Other sections" className="mt-6 flex flex-wrap justify-between gap-2 border-t border-slate-800 pt-4 text-sm">
        {previous ? <Link href={sectionHref(previous.code, undefined, rawQuery)} className="inline-flex min-h-11 items-center text-violet-300 hover:text-violet-200">← {previous.code} {previous.title}</Link> : <span />}
        {next ? <Link href={sectionHref(next.code, undefined, rawQuery)} className="inline-flex min-h-11 items-center text-violet-300 hover:text-violet-200">{next.code} {next.title} →</Link> : <span />}
      </nav>
    </article>
  </>;
}
