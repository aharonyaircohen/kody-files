import type { Octokit } from "@octokit/rest";
import { describe, expect, it, vi } from "vitest";
import { createGitHubFilesTransport } from "@/file-manager/lib/github-files-transport";
import { createServerFilesTransport } from "@/app/files/server-files-transport";
import { assertRefAllowsMutation } from "@/file-manager/lib/ref-policy";
import { searchRef } from "@/file-manager/lib/ref-search";
import { uploadDirectlyToGitHub } from "@/app/files/direct-github-upload";

const mutationMethods = ["writeFile", "deleteFile", "createFolder", "uploadFile", "movePath", "duplicatePath"] as const;
function fixture() {
  const getContent = vi.fn().mockResolvedValue({ data: { type: "file", path: "post.md", sha: "blob", size: 12, encoding: "base64", content: Buffer.from("# Draft only").toString("base64") } });
  const listCommits = vi.fn().mockResolvedValue({ data: [] });
  const getTree = vi.fn().mockResolvedValue({ data: { tree: [{ path: "post.md", type: "blob", size: 12 }], truncated: false } });
  const getCommit = vi.fn().mockResolvedValue({ data: { sha: "resolved-commit" } });
  return { getContent, listCommits, getTree, getCommit,
    octokit: { rest: { repos: { getContent, listCommits, getCommit }, git: { getTree } } } as unknown as Octokit };
}

describe("explicit-ref transports", () => {
  it.each(["draft/post", "main", "v1.0", "a".repeat(40)])("removes every mutation capability for %s", (ref) => {
    const { octokit } = fixture();
    for (const transport of [createGitHubFilesTransport(octokit, "acme", "repo", ref), createServerFilesTransport("acme", "repo", "fixture-token", ref)]) {
      for (const method of mutationMethods) expect(transport[method]).toBeUndefined();
      expect(transport.cacheKey).toContain(`@${ref}`);
      expect(transport.externalUrl?.("post.md", "file")).toContain(encodeURIComponent(ref));
    }
    expect(() => assertRefAllowsMutation(ref)).toThrow("read-only");
  });
  it("threads the selected ref into listings, contents, history and historical reads", async () => {
    const { octokit, getContent, listCommits } = fixture();
    const transport = createGitHubFilesTransport(octokit, "acme", "repo", "draft/post");
    await transport.listDir("");
    await transport.readFile("post.md");
    await transport.history!("post.md");
    await transport.readVersion!("post.md", "old-commit");
    expect(getContent.mock.calls.map(([args]) => args.ref)).toEqual(["draft/post", "draft/post", "old-commit"]);
    expect(listCommits).toHaveBeenCalledWith(expect.objectContaining({ sha: "draft/post" }));
  });
  it("sends ref on every browser read without putting credentials in URLs", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ result: [] }) });
    vi.stubGlobal("fetch", fetcher);
    try {
      const transport = createServerFilesTransport("acme", "repo", "fixture-token", "draft/post");
      await transport.listDir(""); await transport.readFile("post.md");
      await transport.search!("draft"); await transport.history!("post.md"); await transport.readVersion!("post.md", "abc");
      for (const [url, options] of fetcher.mock.calls) {
        expect(url).toBe("/api/files");
        expect(JSON.parse(options.body)).toMatchObject({ ref: "draft/post" });
        expect(options.body).not.toContain("fixture-token");
      }
    } finally { vi.unstubAllGlobals(); }
  });
  it("searches the selected snapshot, never default-branch code search", async () => {
    const { octokit, getContent, getTree } = fixture();
    expect((await searchRef(octokit, "acme", "repo", "draft/post", "Draft")).results[0].path).toBe("post.md");
    expect(getTree).toHaveBeenCalledWith(expect.objectContaining({ tree_sha: "resolved-commit" }));
    expect(getContent).toHaveBeenCalledWith(expect.objectContaining({ ref: "resolved-commit" }));
    getTree.mockResolvedValue({ data: { tree: [], truncated: true } });
    await expect(searchRef(octokit, "acme", "repo", "draft/post", "Draft")).rejects.toThrow("limited");
  });
  it("rejects direct binary uploads before file encoding or GitHub access", async () => {
    await expect(uploadDirectlyToGitHub("acme", "repo", "fixture-token", "file.bin", new File(["data"], "file.bin"), "draft/post")).rejects.toThrow("read-only");
  });
});
