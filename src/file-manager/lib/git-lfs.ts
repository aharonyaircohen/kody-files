/** Git LFS pointers are metadata, never preview/download payloads. */
export function parseLfsPointer(bytes: Uint8Array): { oid: string; size: number } | null {
  if (bytes.length > 1024) return null;
  const match = /^version https:\/\/git-lfs.github.com\/spec\/v1\r?\n(?:ext-[^\r\n]+\r?\n)*oid sha256:([a-f0-9]{64})\r?\nsize (0|[1-9][0-9]*)\r?\n?$/.exec(
    new TextDecoder().decode(bytes),
  );
  if (!match) return null;
  const size = Number(match[2]);
  return Number.isSafeInteger(size) ? { oid: match[1], size } : null;
}

/** Only accept GitHub's media hosts; never return arbitrary upstream URLs. */
export function lfsMediaUrl(downloadUrl: string | null | undefined): string {
  const url = new URL(downloadUrl ?? "");
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !["media.githubusercontent.com", "raw.githubusercontent.com"].includes(url.hostname)) {
    throw new Error("GitHub did not provide an LFS media URL");
  }
  if (url.hostname === "raw.githubusercontent.com") {
    url.hostname = "media.githubusercontent.com";
    url.pathname = `/media${url.pathname}`;
  }
  return url.href;
}
