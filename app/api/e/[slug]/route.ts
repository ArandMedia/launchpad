import { NextRequest, NextResponse } from "next/server";
import { blobStore } from "@/lib/exaptation-blob-store";
import { countExperiment } from "@/lib/exaptation-service";

// Public: counts one "I'd use this" press on an approved experiment page.
// No personal details are collected.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const updated = await countExperiment(slug.slice(0, 80), "interested", blobStore);
  if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
