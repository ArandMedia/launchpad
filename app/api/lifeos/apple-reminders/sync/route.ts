import { type NextRequest, NextResponse } from "next/server";
import { appleRemindersSyncWait, appleRemindersTimestamp, appleRemindersTokenHash, appleRemindersTokenPattern, maxAppleRemindersBody, parseAppleRemindersSnapshot } from "@/lib/apple-reminders";
import { db } from "@/lib/db";
import { encryptAppleReminders } from "@/lib/lifeos-core";

function respond(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readSnapshot(req: NextRequest) {
  if (!req.body || Number(req.headers.get("content-length")) > maxAppleRemindersBody) return null;
  const reader = req.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.length;
      if (size > maxAppleRemindersBody) return null;
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function POST(req: NextRequest) {
  // Answer before touching the database, so syncs outside the window don't wake it.
  const wait = appleRemindersSyncWait(new Date());
  if (wait > 0) {
    return NextResponse.json(
      { error: "LaunchPAD accepts reminder syncs at 3 AM, 11 AM and 5 PM Central so its database can sleep. Try again after Retry-After.", retryAfterSeconds: wait },
      { status: 429, headers: { "Cache-Control": "private, no-store", "Retry-After": String(wait) } },
    );
  }
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  const ownerId = process.env.LIFEOS_OWNER_USER_ID;
  const invalidKey = () => respond({ error: "Invalid sync key" }, 401);
  if (!ownerId || !token || !appleRemindersTokenPattern.test(token)) return invalidKey();
  const tokenHash = appleRemindersTokenHash(token);
  const connection = await db.lifeOSAppleReminders.findFirst({ where: { ownerId, tokenHash }, select: { ownerId: true } });
  if (!connection) return invalidKey();
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return respond({ error: "Expected a JSON reminder snapshot" }, 415);
  }

  const body = await readSnapshot(req);
  const snapshotAt = appleRemindersTimestamp(body?.snapshotAt);
  const snapshot = parseAppleRemindersSnapshot(body?.lists === undefined ? body?.reminders : { lists: body.lists });
  const lastSyncedAt = new Date();
  if (!snapshotAt || snapshotAt.valueOf() > lastSyncedAt.valueOf() + 5 * 60_000 || !snapshot) {
    return respond({ error: "Invalid reminder snapshot" }, 400);
  }

  const stored = await db.lifeOSAppleReminders.updateMany({
    where: { ownerId, tokenHash, OR: [{ snapshotAt: null }, { snapshotAt: { lt: snapshotAt } }] },
    data: { ...encryptAppleReminders(snapshot.fullLists ? { lists: snapshot.lists } : body.reminders), snapshotAt, lastSyncedAt },
  });
  if (!stored.count) return respond({ error: "Snapshot is out of date or the sync key has changed" }, 409);
  return respond({ count: snapshot.lists.reduce((count, list) => count + list.items.length, 0) });
}
