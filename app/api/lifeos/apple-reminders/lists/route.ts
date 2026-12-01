import { NextResponse } from "next/server";
import { readAppleReminders, reminderSnapshotFields } from "@/lib/apple-reminders";
import { db } from "@/lib/db";
import { lifeOSOwner } from "@/lib/lifeos-auth";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return NextResponse.json({ error: "Not found" }, { status: 404, headers });
  const connection = await db.lifeOSAppleReminders.findUnique({ where: { ownerId }, select: reminderSnapshotFields });
  try {
    const snapshot = readAppleReminders(connection);
    return NextResponse.json({
      connected: Boolean(connection),
      lastSyncedAt: connection?.lastSyncedAt ?? null,
      fullLists: snapshot?.fullLists ?? false,
      lists: snapshot?.lists ?? [],
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Unable to read the last sync." }, { status: 500, headers });
  }
}
