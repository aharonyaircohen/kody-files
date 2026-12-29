import { assertRefAllowsMutation } from "@/file-manager/lib/ref-policy";
import { commitGitHubTreeMutation } from "@/shared/github/github-tree-commit";
import { DEFAULT_FILE_UPLOAD_POLICY } from "@/file-manager/lib/file-upload-policy";
import type { FileWriteResult } from "@/file-manager/lib/transport";

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Could not encode file for GitHub"));
        return;
      }
      const separator = result.indexOf(",");
      if (separator < 0 || !result.slice(0, separator).endsWith(";base64")) {
        reject(new Error("Could not encode file for GitHub"));
        return;
      }
      resolve(result.slice(separator + 1));
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.onabort = () => reject(new Error("File reading was cancelled"));
    reader.readAsDataURL(file);
  });
}

/** Upload from the browser to GitHub, keeping file bytes out of Vercel Functions. */
export async function uploadDirectlyToGitHub(
  owner: string,
  repo: string,
  token: string,
  path: string,
  file: File,
  ref?: string,
): Promise<FileWriteResult> {
  assertRefAllowsMutation(ref);
  if (file.size > DEFAULT_FILE_UPLOAD_POLICY.maxBytes) {
    throw new Error("File exceeds the 30 MB upload limit");
  }

  const [content, { Octokit }] = await Promise.all([
    readFileAsBase64(file),
    import("@octokit/rest"),
  ]);
  const octokit = new Octokit({ auth: token });
  const blob = await octokit.git.createBlob({
    owner,
    repo,
    content,
    encoding: "base64",
  });
  const repository = await octokit.repos.get({ owner, repo });
  await commitGitHubTreeMutation(octokit, {
    owner,
    repo,
    ref: repository.data.default_branch,
  }, {
    message: `chore: upload ${path}`,
    buildChanges: () => [{ path, mode: "100644", type: "blob", sha: blob.data.sha }],
  });
  return { version: blob.data.sha };
}
