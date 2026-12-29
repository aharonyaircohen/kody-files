import { describe, expect, it } from "vitest";
import { buildWorkspaceLink, parseWorkspaceLink, isValidRef } from "@/file-manager/lib/workspace-link";
import { fileRequest } from "@/auth/file-request";

describe("validated workspace links", () => {
  it("round trips branches, tags, SHA, spaces and Hebrew paths without credentials", () => {
    for (const ref of ["content/four-worlds-post-draft", "v1.2.3", "a".repeat(40)]) {
      const target = { repo: "aharonyaircohen/digital-reality-source", ref, path: "content/שלום world.md" };
      expect(parseWorkspaceLink(new URL(buildWorkspaceLink(target), "https://example.test").searchParams)).toEqual(target);
    }
  });
  it("normalizes folder separators and preserves path-only compatibility", () => {
    expect(parseWorkspaceLink(new URLSearchParams("path=content//posts/"))).toEqual({ path: "content/posts" });
    expect(parseWorkspaceLink(new URLSearchParams())).toEqual({ path: "" });
  });
  it.each(["repo=https://evil.test/repo", "repo=owner/..", "repo=a/b/c", "ref=../main", "ref=branch%00", "ref=a.lock", "ref=a@{b", "path=../secret", "path=/absolute", "path=a\\b", "path=%252e%252e/secret", "path=%25252e%25252e/secret", "repo=a/b&repo=c/d", "ref=", "path=a%00b"])("rejects unsafe input: %s", (query) => {
    expect(() => parseWorkspaceLink(new URLSearchParams(query))).toThrow();
  });
  it("uses the same validation for transport requests", () => {
    const input = { owner: "acme", repo: "repo", op: "readFile", path: "post.md", ref: "draft/post" };
    expect(fileRequest.safeParse(input).success).toBe(true);
    expect(fileRequest.safeParse({ ...input, ref: "../main" }).success).toBe(false);
    expect(fileRequest.safeParse({ ...input, path: "%2e%2e/secret" }).success).toBe(false);
    expect(isValidRef("refs/tags/v1.0")).toBe(true);
  });
});
