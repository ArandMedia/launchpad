import { db } from "@/lib/db";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import type { OmnisSectionSummary } from "@/lib/omnis-library";
import DomainWorkspace from "../domain-workspace";
import SectionHeader from "../section-header";
import BinderSearch, { type LibraryDetails } from "./binder-search";
import OmnisMindMap from "./omnis-mind-map";

export const dynamic = "force-dynamic";

async function loadBinder(): Promise<LibraryDetails | null> {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return null;
  const row = await db.omnisLibrary.findUnique({ where: { ownerId } });
  if (!row) return null;
  const headings = await db.omnisLibraryEntry.findMany({
    where: { ownerId },
    select: { sectionCode: true, heading: true, level: true, anchor: true, page: true },
    orderBy: [{ sectionOrder: "asc" }, { order: "asc" }],
  });
  return {
    title: row.title,
    version: row.version,
    adoptedOn: row.adoptedOn,
    sourceName: row.sourceName,
    entryCount: row.entryCount,
    uploadedAt: row.uploadedAt.toISOString(),
    sections: row.sections as unknown as OmnisSectionSummary[],
    headings,
  };
}

export default async function OmnisPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const query = ((await searchParams).q ?? "").slice(0, 200);
  const binder = await loadBinder();
  return <>
    <SectionHeader eyebrow="Lifelong mission" title="Operation OMNIS" description="Map the systems and milestones required to establish clean water, nutrition, healthcare, education, and safe shelter as accessible necessities for every human on Earth." />
    <OmnisMindMap />
    <section id="binder-search" aria-labelledby="binder-search-title" className="mt-5 scroll-mt-6 space-y-3">
      <div>
        <h2 id="binder-search-title" className="text-lg font-semibold text-violet-300">Binder search</h2>
        <p className="mt-1 text-sm leading-6 text-slate-400">Search the adopted Operation OMNIS master binder by section, heading or any word in it, then jump straight to the passage.</p>
      </div>
      <BinderSearch library={binder} initialQuery={query} />
    </section>
    <details className="mt-5 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5">
      <summary className="min-h-11 cursor-pointer py-2 text-lg font-semibold text-violet-300">Strategy details & evidence</summary>
      <p className="mt-1 text-sm leading-6 text-slate-400">Open the deeper operating-state, routines, next actions, evidence, and principles that support the visual mission map.</p>
      <DomainWorkspace domainKey="OMNIS" />
    </details>
  </>;
}
