import { FileManagerApp } from "@/app/files/FileManagerApp";
import { parseWorkspaceLink, type WorkspaceLink } from "@/file-manager/lib/workspace-link";

export default async function Home({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const values = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["repo", "ref", "path"]) {
    const value = values[key];
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, item);
  }
  let link: WorkspaceLink = { path: "" };
  let linkError = "";
  try { link = parseWorkspaceLink(params); }
  catch (error) { linkError = error instanceof Error ? error.message : "Invalid file link."; }
  return <FileManagerApp initialPath={link.path} initialRepo={link.repo} initialRef={link.ref} initialLinkError={linkError} />;
}
