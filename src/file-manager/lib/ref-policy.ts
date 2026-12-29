import type { FilesTransport } from "./transport";

export const READ_OPERATIONS = new Set(["listDir", "readFile", "search", "history", "readVersion"]);

/** Explicit refs are immutable browsing contexts, including an explicit default ref. */
export function assertRefAllowsMutation(ref?: string): void {
  if (ref) throw Object.assign(new Error("This ref is read-only. Open the default branch to edit."), { status: 403 });
}

export function applyRefPolicy(transport: FilesTransport, ref?: string): FilesTransport {
  if (!ref) return transport;
  const { listDir, readFile, externalUrl, search, history, readVersion, cacheKey } = transport;
  return { listDir, readFile, externalUrl, search, history, readVersion, cacheKey };
}
