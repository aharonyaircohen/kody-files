import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/repository/route";

const github = vi.hoisted(() => ({ get: vi.fn(), getCommit: vi.fn() }));
vi.mock("@octokit/rest", () => ({ Octokit: class { repos = github; } }));
const body = { owner: "acme", repo: "public-repo", ref: "draft/post" };
function request(input: unknown = body, origin = "http://localhost:3335", token = "fixture-token") {
  return new NextRequest("http://localhost:3335/api/repository", {
    method: "POST", headers: { origin, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

describe("deep-linked repository access", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    github.get.mockResolvedValue({ data: { owner: { login: "acme" }, name: "public-repo", full_name: "acme/public-repo", private: false, default_branch: "main", unused: "never returned" } });
    github.getCommit.mockResolvedValue({ data: { sha: "resolved" } });
  });
  it("resolves accessible repositories directly and validates branch/tag/SHA access", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(github.getCommit).toHaveBeenCalledWith({ owner: "acme", repo: "public-repo", ref: "draft/post" });
    expect(await response.json()).toEqual({ repository: { owner: "acme", repo: "public-repo", fullName: "acme/public-repo", private: false, defaultBranch: "main" } });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("rejects unsafe and cross-origin input before contacting GitHub", async () => {
    expect((await POST(request({ ...body, ref: "../main" }))).status).toBe(400);
    expect((await POST(request(body, "https://evil.test"))).status).toBe(403);
    expect((await POST(request(body, "http://localhost:3335", ""))).status).toBe(401);
    expect(github.get).not.toHaveBeenCalled();
  });
  it("returns friendly errors without reflecting GitHub errors or credentials", async () => {
    github.getCommit.mockRejectedValue(new Error("fixture-token private details"));
    const response = await POST(request());
    expect(response.status).toBe(404);
    const text = await response.text();
    expect(text).toContain("Check the link");
    expect(text).not.toContain("fixture-token");
  });
});
