import { Octokit } from "@octokit/rest";
import { NextResponse, type NextRequest } from "next/server";
import { sameOrigin, tokenFromRequest } from "@/auth/token";
import { repository } from "@/auth/file-request";

export const runtime = "nodejs";

/** Resolve access directly, including accessible public repos absent from the picker. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const token = tokenFromRequest(request);
  if (!token) return NextResponse.json({ error: "GitHub token required" }, { status: 401 });
  const input = repository.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Invalid repository or ref" }, { status: 400 });
  try {
    const octokit = new Octokit({ auth: token });
    const { owner, repo, ref } = input.data;
    const { data } = await octokit.repos.get({ owner, repo });
    if (ref) await octokit.repos.getCommit({ owner, repo, ref });
    return NextResponse.json({ repository: {
      owner: data.owner.login, repo: data.name, fullName: data.full_name,
      private: data.private, defaultBranch: data.default_branch,
    } }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not open this repository or ref. Check the link and token access." }, { status: 404 });
  }
}
