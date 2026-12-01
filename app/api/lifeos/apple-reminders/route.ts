import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { appleRemindersTokenHash } from "@/lib/apple-reminders";

const noStore = { "Cache-Control": "private, no-store" };
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
const statusFields = { lastSyncedAt: true } as const;

export async function GET() {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return notFound();
  const connection = await db.lifeOSAppleReminders.findUnique({ where: { ownerId }, select: statusFields });
  return NextResponse.json({ connection }, { headers: noStore });
}

export async function POST() {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return notFound();
  const token = `lpr_${randomBytes(32).toString("base64url")}`;
  const tokenHash = appleRemindersTokenHash(token);
  const connection = await db.lifeOSAppleReminders.upsert({
    where: { ownerId },
    create: { ownerId, tokenHash },
    update: { tokenHash, snapshotAt: null },
    select: statusFields,
  });
  return NextResponse.json({ token, connection }, { headers: noStore });
}

export async function DELETE() {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return notFound();
  await db.lifeOSAppleReminders.deleteMany({ where: { ownerId } });
  return NextResponse.json({ connection: null }, { headers: noStore });
}
