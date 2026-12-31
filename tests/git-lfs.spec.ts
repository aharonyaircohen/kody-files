import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parseLfsPointer, lfsMediaUrl } from "@/file-manager/lib/git-lfs";
import { readFile, stringToBase64 } from "@/file-manager/lib/repo-files";

const pointer = readFileSync(new URL("./fixtures/audio-lfs.pointer", import.meta.url), "utf8");
const mediaUrl = "https://media.githubusercontent.com/media/acme/private/main/audio.wav?token=short-lived-capability";

describe("Git LFS reads", () => {
  it("returns media metadata rather than the pointer, scoped to the requested ref", async () => {
    const getContent = vi.fn().mockResolvedValue({ data: {
      type: "file", path: "audio.wav", sha: "pointer-blob", size: 1887618,
      encoding: "base64", content: stringToBase64(pointer), download_url: mediaUrl,
    } });
    const result = await readFile({ rest: { repos: { getContent } } } as never, "acme", "private", "audio.wav", "release/audio");
    expect(result).toEqual({ path: "audio.wav", sha: "pointer-blob", size: 1887618,
      content: "", base64Content: "", isBinary: true, encoding: "base64", mediaUrl });
    expect(getContent).toHaveBeenCalledWith({ owner: "acme", repo: "private", path: "audio.wav", ref: "release/audio" });
  });

  it("detects a pointer loaded through the blob fallback", async () => {
    const octokit = { rest: { repos: { getContent: vi.fn().mockResolvedValue({ data: {
      type: "file", sha: "pointer-blob", encoding: "none", download_url: mediaUrl,
    } }) }, git: { getBlob: vi.fn().mockResolvedValue({ data: { encoding: "base64", content: stringToBase64(pointer) } }) } } };
    expect(await readFile(octokit as never, "acme", "private", "audio.wav")).toMatchObject({ mediaUrl, base64Content: "" });
  });

  it("preserves access denials without resolving a media URL", async () => {
    const error = Object.assign(new Error("Forbidden"), { status: 403 });
    const octokit = { rest: { repos: { getContent: vi.fn().mockRejectedValue(error) } } };
    await expect(readFile(octokit as never, "acme", "private", "audio.wav")).rejects.toBe(error);
  });

  it("does not return pointers when GitHub has no media URL", async () => {
    const octokit = { rest: { repos: { getContent: vi.fn().mockResolvedValue({ data: {
      type: "file", encoding: "base64", content: stringToBase64(pointer), download_url: null,
    } }) } } };
    await expect(readFile(octokit as never, "acme", "private", "audio.wav")).rejects.toThrow();
  });
});

describe("pointer parsing and media URL boundary", () => {
  it("accepts canonical pointers and CRLF", () => {
    expect(parseLfsPointer(Buffer.from(pointer))).toMatchObject({ size: 1887618 });
    expect(parseLfsPointer(Buffer.from(pointer.replaceAll("\n", "\r\n")))).toMatchObject({ size: 1887618 });
  });
  it.each(["hello", pointer.replace("sha256:", "sha1:"), pointer.replace("1887618", "9007199254740992"), pointer + "extra", "x".repeat(1025)])("rejects malformed or ordinary content", (content) => {
    expect(parseLfsPointer(Buffer.from(content))).toBeNull();
  });
  it("uses the media endpoint for raw URLs and preserves the temporary capability", () => {
    expect(lfsMediaUrl(mediaUrl)).toBe(mediaUrl);
    expect(lfsMediaUrl("https://raw.githubusercontent.com/acme/private/main/audio.wav?token=temporary")).toBe("https://media.githubusercontent.com/media/acme/private/main/audio.wav?token=temporary");
  });
  it.each([null, "http://media.githubusercontent.com/file", "https://evil.example/file", "https://media.githubusercontent.com.evil.example/file", "https://user:pass@media.githubusercontent.com/file"]) (
    "rejects an unsafe media destination", (url) => expect(() => lfsMediaUrl(url)).toThrow(),
  );
});
