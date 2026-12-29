import type { Octokit } from "@octokit/rest";
import { readFile, type SearchResult } from "./repo-files";
import { githubFileUrl } from "./file-paths";

export class RefSearchLimitError extends Error {
  readonly status = 422;
  constructor() {
    super("Ref search is limited to 200 files of up to 256 KB. Browse the tree to find other files.");
  }
}

/** GitHub code search ignores branches; search a bounded snapshot instead. */
export async function searchRef(octokit: Octokit, owner: string, repo: string, ref: string, query: string) {
  const commit = await octokit.rest.repos.getCommit({ owner, repo, ref });
  const sha = commit.data.sha;
  const { data } = await octokit.rest.git.getTree({ owner, repo, tree_sha: sha, recursive: "1" });
  const files = data.tree.filter((entry) => entry.type === "blob" && entry.mode !== "120000" && (entry.size ?? 0) <= 256 * 1024);
  if (data.truncated || files.length > 200) {
    throw new RefSearchLimitError();
  }
  const results: SearchResult[] = [];
  const needle = query.toLocaleLowerCase();
  // Small batches bound GitHub API concurrency and memory use.
  for (let index = 0; index < files.length; index += 5) {
    const batch = await Promise.all(files.slice(index, index + 5).map(async (entry) => {
      if (!entry.path) return null;
      const file = await readFile(octokit, owner, repo, entry.path, sha);
      if (!file || file.isBinary) return null;
      const match = file.content.toLocaleLowerCase().indexOf(needle);
      if (match < 0 && !entry.path.toLocaleLowerCase().includes(needle)) return null;
      const start = Math.max(0, match - 100);
      return { path: entry.path, snippet: file.content.slice(start, start + 600),
        lineInFragment: match < 0 ? null : file.content.slice(0, match).split("\n").length,
        url: githubFileUrl(owner, repo, entry.path, "file", ref) };
    }));
    results.push(...batch.filter((item): item is SearchResult => item !== null));
  }
  return { results, total: results.length };
}
