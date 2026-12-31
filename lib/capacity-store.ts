import { get, put } from "@vercel/blob";
import { DEFAULT_HOURS, parseHours, parseReading, CAPACITY_FORMAT, addReading, type CapacityDoc } from "./capacity";

// One private JSON file in the same Blob store the Exaptation Engine uses, so
// there is no migration. Unlike that store, a failed read throws here: treating
// it as empty would let the next save erase the history.
const KEY = "capacity/readings.json";

export async function loadCapacity(): Promise<CapacityDoc> {
  const empty: CapacityDoc = { hoursPerWeek: DEFAULT_HOURS, readings: [] };
  const result = await get(KEY, { access: "private", useCache: false });
  if (!result) return empty;
  if (result.statusCode !== 200 || !result.stream) throw new Error("Capacity readings couldn't be read");
  const saved = (await new Response(result.stream).json()) as Partial<CapacityDoc> | null;
  const hoursPerWeek = parseHours(saved?.hoursPerWeek) ?? DEFAULT_HOURS;
  const readings = Array.isArray(saved?.readings) ? saved.readings : [];
  return readings.reduce<CapacityDoc>((doc, item) => {
    const parsed = parseReading({ ...item, format: CAPACITY_FORMAT });
    return "reading" in parsed ? addReading(doc, parsed.reading) : doc;
  }, { ...empty, hoursPerWeek });
}

export async function saveCapacity(doc: CapacityDoc) {
  await put(KEY, JSON.stringify(doc), { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
}
