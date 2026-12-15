import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import {
  MAX_OMNIS_UPLOAD_BYTES,
  parseOmnisMarkdown,
  parseOmnisPack,
  searchOmnis,
  type OmnisSectionSummary,
} from "@/lib/omnis-library";

// Private Operation OMNIS binder library, owner-only.
// GET            -> library details and the section directory (no body text)
// GET ?q=words   -> ranked search results with highlighted snippets
// PUT            -> upload or replace the library (JSON search pack or Markdown)
// DELETE         -> remove the library

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const fail = () => NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
const invalid = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function GET(req: NextRequest) {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return fail();
  const library = await db.omnisLibrary.findUnique({ where: { ownerId } });
  if (!library) return NextResponse.json({ library: null }, { headers: NO_STORE });

  const query = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 200);
  if (query) {
    const entries = await db.omnisLibraryEntry.findMany({
      where: { ownerId },
      select: { sectionCode: true, sectionTitle: true, sectionOrder: true, order: true, heading: true, level: true, anchor: true, page: true, text: true },
      orderBy: [{ sectionOrder: "asc" }, { order: "asc" }],
    });
    const { results, total } = searchOmnis(entries, query, 60);
    return NextResponse.json({ query, results, total }, { headers: NO_STORE });
  }

  const headings = await db.omnisLibraryEntry.findMany({
    where: { ownerId },
    select: { sectionCode: true, heading: true, level: true, anchor: true, page: true },
    orderBy: [{ sectionOrder: "asc" }, { order: "asc" }],
  });
  return NextResponse.json({
    library: {
      title: library.title,
      version: library.version,
      adoptedOn: library.adoptedOn,
      sourceName: library.sourceName,
      entryCount: library.entryCount,
      uploadedAt: library.uploadedAt,
      sections: library.sections as unknown as OmnisSectionSummary[],
    },
    headings,
  }, { headers: NO_STORE });
}

export async function PUT(req: NextRequest) {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return fail();

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_OMNIS_UPLOAD_BYTES) return invalid("The file is larger than 5 MB.", 413);
  const body = await req.text();
  if (!body.trim()) return invalid("The file is empty.");
  if (Buffer.byteLength(body, "utf8") > MAX_OMNIS_UPLOAD_BYTES) return invalid("The file is larger than 5 MB.", 413);

  let fileName = req.headers.get("x-file-name") ?? "";
  try { fileName = decodeURIComponent(fileName); } catch { /* keep the raw header */ }
  fileName = fileName.slice(0, 200);
  const contentType = req.headers.get("content-type") ?? "";
  let parsed: ReturnType<typeof parseOmnisPack>;
  if (contentType.includes("json") || /^\s*\{/.test(body)) {
    let raw: unknown;
    try { raw = JSON.parse(body); } catch { return invalid("That JSON file couldn't be read."); }
    parsed = parseOmnisPack(raw);
  } else {
    parsed = parseOmnisMarkdown(body, fileName);
  }
  if ("error" in parsed) return invalid(parsed.error);

  const { pack } = parsed;
  const sections: OmnisSectionSummary[] = pack.sections.map(({ entries: _entries, ...summary }) => summary);
  const rows = pack.sections.flatMap((section, sectionOrder) => section.entries.map((entry, order) => ({
    ownerId,
    sectionCode: section.code,
    sectionTitle: section.title,
    sectionOrder,
    order,
    level: entry.level,
    heading: entry.heading,
    anchor: entry.anchor,
    page: entry.page,
    text: entry.text,
  })));
  const details = {
    title: pack.title,
    version: pack.version,
    adoptedOn: pack.adoptedOn,
    sourceName: pack.source || fileName,
    sections: sections as unknown as Prisma.InputJsonValue,
    entryCount: rows.length,
    uploadedAt: new Date(),
  };

  await db.$transaction([
    db.omnisLibraryEntry.deleteMany({ where: { ownerId } }),
    db.omnisLibrary.upsert({ where: { ownerId }, create: { ownerId, ...details }, update: details }),
    db.omnisLibraryEntry.createMany({ data: rows }),
    db.lifeOSActivity.create({ data: { ownerId, domainKey: "OMNIS", entityType: "OMNIS_LIBRARY", entityId: ownerId, action: "UPLOADED", summary: `${pack.title} loaded: ${sections.length} sections, ${rows.length} headings` } }),
  ]);

  return NextResponse.json({ ok: true, sections: sections.length, entries: rows.length }, { headers: NO_STORE });
}

export async function DELETE() {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return fail();
  await db.$transaction([
    db.omnisLibraryEntry.deleteMany({ where: { ownerId } }),
    db.omnisLibrary.deleteMany({ where: { ownerId } }),
    db.lifeOSActivity.create({ data: { ownerId, domainKey: "OMNIS", entityType: "OMNIS_LIBRARY", entityId: ownerId, action: "DELETED", summary: "Operation OMNIS binder library removed" } }),
  ]);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
