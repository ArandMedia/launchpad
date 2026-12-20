// Small helpers for data kept in this browser only (localStorage).

export function readStored(key: string): unknown {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(key) || "null");
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: unknown) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked; what's on screen still works.
  }
}
