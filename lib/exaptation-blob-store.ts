import { get, put } from "@vercel/blob";
import type { JsonStore } from "./exaptation-store";

// The Vercel Blob version of the store. Documents are private and are only
// read and written by LaunchPAD's own server routes.
export const blobStore: JsonStore = {
  async read<T>(key: string) {
    try {
      const result = await get(key, { access: "private" });
      if (result?.statusCode !== 200 || !result.stream) return null;
      return (await new Response(result.stream).json()) as T;
    } catch {
      return null;
    }
  },
  async write(key: string, value: unknown) {
    await put(key, JSON.stringify(value), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
  },
};
