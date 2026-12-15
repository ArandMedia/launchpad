import { db } from "@/lib/db";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import type { OmnisSectionSummary } from "@/lib/omnis-library";
import SectionHeader from "../../section-header";
import OmnisTabs from "../omnis-tabs";
import LibraryWorkspace, { type LibraryDetails } from "./library-workspace";

export const dynamic = "force-dynamic";

export default async function OmnisLibraryPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ownerId = await lifeOSOwner();
  const query = ((await searchParams).q ?? "").slice(0, 200);
  let library: LibraryDetails | null = null;
  if (ownerId) {
    const row = await db.omnisLibrary.findUnique({ where: { ownerId } });
    if (row) {
      const headings = await db.omnisLibraryEntry.findMany({
        where: { ownerId },
        select: { sectionCode: true, heading: true, level: true, anchor: true, page: true },
        orderBy: [{ sectionOrder: "asc" }, { order: "asc" }],
      });
      library = {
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
  }

  return <>
    <SectionHeader eyebrow="Lifelong mission" title="Operation OMNIS" description="Search the adopted master binder by section, heading or any word in it, then jump straight to the passage." />
    <OmnisTabs current="library" />
    <LibraryWorkspace library={library} initialQuery={query} />
  </>;
}
