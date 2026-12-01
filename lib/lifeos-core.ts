import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { validateWorkoutPayload, type WorkoutPayload } from "./lifeos-workouts";
import { validateWorkoutPlanPayload, type WorkoutPlanPayload } from "./lifeos-exercises";
export { DOMAIN_LABELS, INTEGRATION_ADAPTERS, LIFEOS_DOMAINS, isDomainKey, type LifeOSDomainKey } from "./lifeos-domains";

function encryptionKey(purpose = "lifeos-health-v1") {
  const secret = process.env.LIFEOS_HEALTH_ENCRYPTION_KEY || process.env.SESSION_SECRET;
  if (!secret || secret.length < 24) throw new Error("LifeOS encryption is not configured");
  return createHash("sha256").update(`${secret}:${purpose}`).digest();
}

export function encryptHealthPayload(payload: { value: number; note: string }) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey("lifeos-health-v1"), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptHealthPayload(record: { ciphertext: string; iv: string; authTag: string }) {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey("lifeos-health-v1"), Buffer.from(record.iv, "base64"));
  decipher.setAuthTag(Buffer.from(record.authTag, "base64"));
  const plain = Buffer.concat([decipher.update(Buffer.from(record.ciphertext, "base64")), decipher.final()]);
  const parsed = JSON.parse(plain.toString("utf8"));
  if (typeof parsed.value !== "number" || typeof parsed.note !== "string") throw new Error("Invalid health payload");
  return parsed as { value: number; note: string };
}

export function encryptWorkoutPayload(payload: WorkoutPayload) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey("lifeos-workout-v1"), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptWorkoutPayload(record: { ciphertext: string; iv: string; authTag: string }) {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey("lifeos-workout-v1"), Buffer.from(record.iv, "base64"));
  decipher.setAuthTag(Buffer.from(record.authTag, "base64"));
  const plain = Buffer.concat([decipher.update(Buffer.from(record.ciphertext, "base64")), decipher.final()]);
  const parsed: unknown = JSON.parse(plain.toString("utf8"));
  if (!validateWorkoutPayload(parsed)) throw new Error("Invalid workout payload");
  return parsed;
}

export function encryptWorkoutPlanPayload(payload: WorkoutPlanPayload) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey("lifeos-workout-plan-v1"), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), authTag: cipher.getAuthTag().toString("base64") };
}

export function decryptWorkoutPlanPayload(record: { ciphertext: string; iv: string; authTag: string }) {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey("lifeos-workout-plan-v1"), Buffer.from(record.iv, "base64"));
  decipher.setAuthTag(Buffer.from(record.authTag, "base64"));
  const plain = Buffer.concat([decipher.update(Buffer.from(record.ciphertext, "base64")), decipher.final()]);
  const parsed: unknown = JSON.parse(plain.toString("utf8"));
  if (!validateWorkoutPlanPayload(parsed)) throw new Error("Invalid workout plan payload");
  return parsed;
}

export function encryptCalendarFeedUrl(url: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey("lifeos-calendar-feed-v1"), iv);
  const ciphertext = Buffer.concat([cipher.update(url, "utf8"), cipher.final()]);
  return {
    urlCiphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptCalendarFeedUrl(record: { urlCiphertext: string; iv: string; authTag: string }) {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey("lifeos-calendar-feed-v1"), Buffer.from(record.iv, "base64"));
  decipher.setAuthTag(Buffer.from(record.authTag, "base64"));
  const plain = Buffer.concat([decipher.update(Buffer.from(record.urlCiphertext, "base64")), decipher.final()]);
  const url = plain.toString("utf8");
  if (!url.startsWith("https://")) throw new Error("Invalid calendar feed URL");
  return url;
}

export function encryptAppleReminders(payload: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey("lifeos-apple-reminders-v1"), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), authTag: cipher.getAuthTag().toString("base64") };
}

export function decryptAppleReminders(record: { ciphertext: string; iv: string; authTag: string }): unknown {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey("lifeos-apple-reminders-v1"), Buffer.from(record.iv, "base64"));
  decipher.setAuthTag(Buffer.from(record.authTag, "base64"));
  const plain = Buffer.concat([decipher.update(Buffer.from(record.ciphertext, "base64")), decipher.final()]);
  return JSON.parse(plain.toString("utf8"));
}

