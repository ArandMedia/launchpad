// Server-side storage for the Exaptation Engine: spend ledger, learning log,
// pulse history, experiments and the hand-off queue.
//
// Each document is a small JSON file in the project's Vercel Blob store under
// "exaptation/", so the engine needs no database change. Writes are last-write
// wins, which is fine for one owner and a few scheduled jobs. If the data grows,
// these documents map one-to-one onto database tables.

export interface JsonStore {
  read<T>(key: string): Promise<T | null>;
  write(key: string, value: unknown): Promise<void>;
}

export function memoryStore(initial: Record<string, unknown> = {}): JsonStore & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = { ...initial };
  return {
    data,
    async read<T>(key: string) {
      return key in data ? (JSON.parse(JSON.stringify(data[key])) as T) : null;
    },
    async write(key: string, value: unknown) {
      data[key] = JSON.parse(JSON.stringify(value));
    },
  };
}

export const STORE_KEYS = {
  ledger: (month: string) => `exaptation/ledger-${month}.json`,
  learning: "exaptation/learning.json",
  pulseDay: (day: string) => `exaptation/pulse/${day}.json`,
  pulseIndex: "exaptation/pulse/index.json",
  digest: "exaptation/pulse/digest.json",
  experiments: "exaptation/experiments.json",
  handoff: "exaptation/handoff.json",
  garden: "exaptation/garden.json",
} as const;
