import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

// Silent PCM WAV: no third-party media is fetched by this regression test.
const audio = Buffer.alloc(16044);
audio.write("RIFF", 0); audio.writeUInt32LE(audio.length - 8, 4);
audio.write("WAVEfmt ", 8); audio.writeUInt32LE(16, 16);
audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22);
audio.writeUInt32LE(8000, 24); audio.writeUInt32LE(16000, 28);
audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34);
audio.write("data", 36); audio.writeUInt32LE(audio.length - 44, 40);
const mediaUrl = "https://media.githubusercontent.com/media/octocat/private/main/audio.wav?token=temporary-file-capability";

for (const width of [390, 1280]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`LFS audio preview and real-byte download at ${width}px ${scheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.addInitScript(() => localStorage.setItem("kody-files-token", "fixture-token"));
      await page.route("**/api/auth/token", (route) => route.fulfill({ json: { login: "octocat" } }));
      await page.route("**/api/repos", (route) => route.fulfill({ json: { repositories: [
        { owner: "octocat", repo: "private", fullName: "octocat/private", private: true },
      ] } }));
      await page.route("**/api/repository", (route) => route.fulfill({ json: { repository: {
        owner: "octocat", repo: "private", fullName: "octocat/private", private: true, defaultBranch: "main",
      } } }));
      await page.route("**/api/files", (route) => {
        const input = route.request().postDataJSON();
        const result = input.op === "listDir"
          ? [{ name: "audio.wav", path: "audio.wav", type: "file", size: audio.length, sha: "pointer" }]
          : input.op === "readFile"
            ? { path: "audio.wav", sha: "pointer", size: audio.length, content: "", base64Content: "", isBinary: true, encoding: "base64", mediaUrl }
            : null;
        return route.fulfill({ json: { result } });
      });
      const ranges: string[] = [];
      await page.route("https://media.githubusercontent.com/**", (route) => {
        expect(route.request().headers().authorization).toBeUndefined();
        expect(route.request().url()).not.toContain("fixture-token");
        const range = route.request().headers().range;
        if (range) ranges.push(range);
        const start = range ? Number(/^bytes=(\d+)-/.exec(range)?.[1] ?? 0) : 0;
        return route.fulfill({ status: range ? 206 : 200, body: audio.subarray(start), headers: {
          "Content-Type": "audio/wav", "Accept-Ranges": "bytes", "Access-Control-Allow-Origin": "*",
          ...(range ? { "Content-Range": `bytes ${start}-${audio.length - 1}/${audio.length}` } : {}),
        } });
      });
      await page.goto("/?repo=octocat%2Fprivate&ref=main&path=audio.wav");
      const player = page.getByLabel("Preview of audio.wav");
      await expect(player).toHaveAttribute("src", mediaUrl);
      await expect.poll(() => player.evaluate((node) => (node as HTMLAudioElement).readyState)).toBeGreaterThanOrEqual(2);
      await player.evaluate(async (node) => { const audio = node as HTMLAudioElement; await audio.play(); audio.pause(); audio.currentTime = 0.5; });
      expect(ranges.length).toBeGreaterThan(0);
      await page.getByRole("button", { name: "More file actions" }).click();
      const downloadEvent = page.waitForEvent("download");
      await page.getByRole("menuitem", { name: "Download", exact: true }).click();
      const download = await downloadEvent;
      expect(download.suggestedFilename()).toBe("audio.wav");
      const downloaded = await readFile((await download.path())!);
      expect(createHash("sha256").update(downloaded).digest("hex")).toBe(createHash("sha256").update(audio).digest("hex"));
      await page.screenshot({ path: testInfo.outputPath(`lfs-${width}-${scheme}.png`), fullPage: true });
    });
  }
}
