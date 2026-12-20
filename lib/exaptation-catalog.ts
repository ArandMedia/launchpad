import { THING_KINDS, TRAIT_GROUPS, cleanTraits, emptyTraits, type ExaptationRun, type ThingKind, type TraitSet } from "./exaptation-engine";

// The trait catalog: existing things broken into uses, positives, negatives and
// attributes, so a thing-first run starts from what is already known about it.
//
// It starts as a small seed set in code. Each thing-first run adds the traits
// it found to a personal catalog kept in the browser, so the catalog grows with
// use. The entry shape is plain data on purpose, so it can move into a database
// table (name, kind, field, traits as JSON, updatedAt) when the catalog gets
// big enough to need search across devices.

export type CatalogEntry = {
  name: string;
  kind: ThingKind;
  field: string;
  traits: TraitSet;
  source: "seed" | "mine";
  updatedAt?: string;
};

const seed = (name: string, kind: ThingKind, field: string, traits: TraitSet): CatalogEntry => ({ name, kind, field, traits, source: "seed" });

export const SEED_CATALOG: CatalogEntry[] = [
  seed("Ant colony foraging trails", "biological_trait", "Biology", {
    uses: ["Ants find short paths between the nest and food"],
    positives: ["No central control", "Adapts when a path is blocked", "Shorter paths get reinforced"],
    negatives: ["Slow to settle at first", "Can lock onto a path that is only good enough"],
    attributes: ["Many simple agents", "Signals that fade over time", "Positive feedback"],
  }),
  seed("Battlefield triage", "method", "Military medicine", {
    uses: ["Sort the wounded by urgency when care is scarce"],
    positives: ["Fast decisions under pressure", "Saves the most lives with limited staff"],
    negatives: ["Hard calls about who waits", "Needs regular re-checks as conditions change"],
    attributes: ["A few clear categories", "Simple rules anyone trained can apply", "Repeated reassessment"],
  }),
  seed("Kanban cards (Toyota Production System)", "method", "Manufacturing", {
    uses: ["Signal when to make or move more parts"],
    positives: ["Limits work in progress", "Makes bottlenecks visible", "Cheap to run"],
    negatives: ["Needs steady demand to work well", "Breaks down with constant priority changes"],
    attributes: ["Pull instead of push", "Physical or visual tokens", "Work-in-progress limits"],
  }),
  seed("Aviation preflight checklist", "method", "Aviation", {
    uses: ["Make sure critical steps are never skipped"],
    positives: ["Cuts errors from memory lapses", "Works for experts and beginners"],
    negatives: ["People skip it when it gets long", "Only as good as its items"],
    attributes: ["Short ordered list", "Read and confirm out loud", "Used at set moments"],
  }),
  seed("Rotating savings clubs (ROSCAs)", "business_model", "Community finance", {
    uses: ["Members pool money each cycle and take turns receiving the pot"],
    positives: ["No bank or interest needed", "Builds savings habits through peer support"],
    negatives: ["Depends on trust", "Early receivers can stop paying"],
    attributes: ["Fixed group", "Fixed contribution", "Rotating payout"],
  }),
  seed("Mobile money by text message (M-Pesa)", "technology", "Telecom and finance", {
    uses: ["Send, store and pay money from a basic phone"],
    positives: ["Works without a bank account or smartphone", "Low cost per transfer"],
    negatives: ["Needs a network of cash agents", "Fees weigh on very small payments"],
    attributes: ["Phone number as account", "Cash in and out at local shops", "Text-message interface"],
  }),
  seed("Airline yield management", "method", "Air travel", {
    uses: ["Change seat prices as demand and time to departure change"],
    positives: ["Fills more seats", "Earns more from fixed capacity"],
    negatives: ["Feels unfair to buyers", "Needs good demand forecasts"],
    attributes: ["Perishable inventory", "Price tiers", "Forecast-driven"],
  }),
  seed("Spaced repetition", "method", "Learning science", {
    uses: ["Review material just before it would be forgotten"],
    positives: ["Strong long-term recall for less study time"],
    negatives: ["Needs daily habit", "Best for facts, weaker for skills"],
    attributes: ["Growing gaps between reviews", "Schedule set by how well you recalled"],
  }),
  seed("Elo rating system", "method", "Chess", {
    uses: ["Rate players from game results and predict who wins"],
    positives: ["Simple math", "Self-correcting over time"],
    negatives: ["Slow for new players", "Ignores how a result was won"],
    attributes: ["Single number per player", "Updates after each result", "Expected score from rating gap"],
  }),
  seed("Air traffic control slot allocation", "method", "Aviation", {
    uses: ["Assign takeoff and landing times so planes don't conflict"],
    positives: ["Prevents gridlock at busy airports", "Fair queueing rules"],
    negatives: ["Delays ripple through the network", "Needs shared real-time data"],
    attributes: ["Scarce shared resource", "Time slots", "Central coordination"],
  }),
  seed("Hydraulic ram pump", "technology", "Farming", {
    uses: ["Lift stream water uphill using the water's own flow"],
    positives: ["No fuel or electricity", "Runs for years with little upkeep"],
    negatives: ["Needs a steady stream with some fall", "Wastes most of the water it passes"],
    attributes: ["Two moving parts", "Uses water hammer", "Runs nonstop"],
  }),
  seed("Clay pot evaporative cooling (zeer pot)", "technology", "Traditional practice", {
    uses: ["Keep food cool without electricity"],
    positives: ["Very cheap", "Local materials"],
    negatives: ["Works poorly in humid air", "Needs water added daily"],
    attributes: ["Pot inside a pot with wet sand", "Cools by evaporation"],
  }),
];

const key = (name: string) => name.trim().toLowerCase();

export function findCatalogEntry(name: string, catalog: CatalogEntry[]) {
  const wanted = key(name);
  return catalog.find((entry) => key(entry.name) === wanted) ?? null;
}

// Personal entries come first and replace a seed entry with the same name.
export function mergeCatalog(seedEntries: CatalogEntry[], mine: CatalogEntry[]) {
  const names = new Set(mine.map((entry) => key(entry.name)));
  return [...mine, ...seedEntries.filter((entry) => !names.has(key(entry.name)))];
}

const hasTraits = (traits: TraitSet) => TRAIT_GROUPS.some((group) => traits[group].length > 0);

// Turns a thing-first run into a catalog entry so its traits are kept.
export function catalogEntryFromRun(run: Pick<ExaptationRun, "input" | "report" | "createdAt">): CatalogEntry | null {
  if (run.input.start !== "thing") return null;
  const traits = cleanTraits(run.report.framing.traits);
  if (!hasTraits(traits)) return null;
  const first = run.report.matches.find((match) => key(match.thing) === key(run.input.subject)) ?? run.report.matches[0];
  return {
    name: run.input.subject,
    kind: first?.thingKind ?? "other",
    field: first?.sourceField ?? "",
    traits,
    source: "mine",
    updatedAt: run.createdAt,
  };
}

export function upsertCatalogEntry(mine: CatalogEntry[], entry: CatalogEntry, limit = 200) {
  return [entry, ...mine.filter((item) => key(item.name) !== key(entry.name))].slice(0, limit);
}

export function parseCatalog(value: unknown): CatalogEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || typeof item.name !== "string" || !item.name.trim()) return [];
    return [{
      name: item.name.trim().slice(0, 200),
      kind: THING_KINDS.includes(item.kind) ? item.kind : "other",
      field: typeof item.field === "string" ? item.field.slice(0, 200) : "",
      traits: cleanTraits(item.traits),
      source: "mine" as const,
      updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : undefined,
    }];
  });
}

export { emptyTraits };
