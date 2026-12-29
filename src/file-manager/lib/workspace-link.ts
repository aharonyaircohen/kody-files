/** Canonical, credential-free workspace address shared by the host and API. */
export interface WorkspaceLink { repo?: string; ref?: string; path: string }

export function isValidRepository(value: string): boolean {
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9_.-]{1,100}$/.test(value) &&
    ![".", ".."].includes(value.split("/")[1]!);
}

export function isValidRef(value: string): boolean {
  return value.length > 0 && value.length <= 255 &&
    !/[\x00-\x20\x7f~^:?*\[\\%]/.test(value) &&
    !value.includes("..") && !value.includes("@{") && value !== "@" &&
    value.split("/").every((part) => part.length > 0 && !part.startsWith(".") &&
      !part.endsWith(".") && !part.endsWith(".lock"));
}

export function isValidWorkspacePath(value: string): boolean {
  return value.length <= 2048 && !/[\x00-\x1f\x7f\\]/.test(value) &&
    !value.startsWith("/") && !/%(?:2e|2f|5c|00|25)/i.test(value) &&
    value.split("/").every((part) => part !== "." && part !== "..");
}

export function parseWorkspaceLink(params: URLSearchParams): WorkspaceLink {
  for (const key of ["repo", "ref", "path"]) {
    if (params.getAll(key).length > 1) throw new Error("This file link has duplicate parameters.");
  }
  const repo = params.get("repo") ?? undefined;
  const ref = params.get("ref") ?? undefined;
  const rawPath = params.get("path") ?? "";
  if ((repo !== undefined && !isValidRepository(repo)) ||
      (ref !== undefined && !isValidRef(ref)) || !isValidWorkspacePath(rawPath)) {
    throw new Error("This file link has an invalid repository, ref, or path.");
  }
  return { repo, ref, path: rawPath.replace(/\/{2,}/g, "/").replace(/\/$/, "") };
}

export function buildWorkspaceLink({ repo, ref, path }: WorkspaceLink): string {
  const params = new URLSearchParams();
  if (repo) params.set("repo", repo);
  if (ref) params.set("ref", ref);
  if (path) params.set("path", path);
  return params.size ? `/?${params}` : "/";
}
