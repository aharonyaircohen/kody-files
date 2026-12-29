import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

// Read-only local production QA. The optional GitHub credential stays in this
// Node process; the browser receives a synthetic token and credential-free URLs.
const base = new URL(process.env.BASE_URL ?? "http://localhost:3335");
assert(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname), "QA requires a loopback host");
assert(process.env.DEEP_LINK_FIXTURE, "Set DEEP_LINK_FIXTURE to a JSON file with repo/ref/path/content/sha");
const fixture = JSON.parse(await readFile(process.env.DEEP_LINK_FIXTURE, "utf8"));
const output = resolve(process.env.OUT_DIR ?? "artifacts/deep-link");
await mkdir(output, { recursive: true });
function hostCredential() {
  if (process.env.DEEP_LINK_REAL !== "1") return null;
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 10000 }).trim();
  } catch { throw new Error("Host GitHub authentication unavailable"); }
}
const credential = hostCredential();
const [owner, repo] = fixture.repo.split("/");
const target = { owner, repo, fullName: fixture.repo, private: true, defaultBranch: "main" };
const address = new URL(`/?${new URLSearchParams({ repo: fixture.repo, ref: fixture.ref, path: fixture.path })}`, base).href;
const reads = [];
const results = [];
const browser = await chromium.launch({ args: ["--disable-dev-shm-usage", "--disable-partial-raster"] });
try {
  for (const width of [390, 1280]) {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: theme, serviceWorkers: "block" });
      try {
        await context.addInitScript(() => localStorage.setItem("kody-files-token", "local-read-only-qa"));
        const page = await context.newPage();
        const pageErrors = [];
        page.on("pageerror", () => pageErrors.push("browser-error"));
        await context.route("**/*", async (route) => {
          const request = route.request();
          const url = new URL(request.url());
          if (url.origin !== base.origin) return route.abort();
          if (url.pathname === "/api/auth/token") return route.fulfill({ json: { login: "local-qa" } });
          if (url.pathname === "/api/repos" && !url.search) {
            return route.fulfill({ json: { repositories: [target], repository: target, ...target } });
          }
          if (url.pathname.startsWith("/api/")) {
            const body = request.postDataJSON() ?? {};
            if (url.pathname === "/api/files") {
              assert(["listDir", "readFile", "history", "readVersion", "search"].includes(body.op), "QA blocked a write");
              assert.equal(body.ref, fixture.ref, "Every file read must retain the selected ref");
              reads.push({ op: body.op, path: body.path ?? "", ref: body.ref });
            }
            if (credential) {
              const response = await fetch(request.url(), {
                method: request.method(),
                headers: { "content-type": "application/json", authorization: `Bearer ${credential}`, origin: base.origin },
                body: request.postData(), redirect: "error", signal: AbortSignal.timeout(45000),
              }).catch(() => null);
              assert(response, "Local read request failed");
              assert(response.ok, `Local read API returned ${response.status}`);
              const payload = await response.json();
              if (body.op === "readFile" && body.path === fixture.path) {
                assert.equal(payload.result?.sha, fixture.sha, "The target changed; refresh the fixture before capture");
              }
              return route.fulfill({ status: response.status, json: payload });
            }
            if (url.pathname !== "/api/files") return route.fulfill({ json: { repository: target, ...target } });
            const parts = fixture.path.split("/");
            const level = body.path ? body.path.split("/").length : 0;
            const result = body.op === "listDir"
              ? [{ name: parts[level], path: parts.slice(0, level + 1).join("/"), type: level < parts.length - 1 ? "dir" : "file", sha: fixture.sha, size: Buffer.byteLength(fixture.content) }]
              : body.op === "readFile" && body.path === fixture.path
                ? { path: fixture.path, sha: fixture.sha, content: fixture.content, base64Content: Buffer.from(fixture.content).toString("base64"), size: Buffer.byteLength(fixture.content), isBinary: false, encoding: "base64" }
                : null;
            return route.fulfill({ json: { result } });
          }
          return route.continue();
        });
        await page.goto(address);
        await page.locator(".prose h1").first().waitFor({ timeout: 45000 });
        await page.getByText(fixture.ref, { exact: false }).first().waitFor();
        assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
        assert.equal(new URL(page.url()).searchParams.get("repo"), fixture.repo);
        assert.equal(new URL(page.url()).searchParams.get("ref"), fixture.ref);
        assert.equal(new URL(page.url()).searchParams.get("path"), fixture.path);
        assert.equal(await page.locator(".monaco-editor").count(), 0, "Markdown opens in preview");
        const metrics = await page.locator(".prose").first().evaluate((element) => {
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          const list = element.querySelector("ul,ol");
          const quote = element.querySelector("blockquote");
          return { dir: element.getAttribute("dir"), direction: style.direction, align: style.textAlign,
            x: rect.x, right: rect.right, width: rect.width, viewport: innerWidth,
            overflow: document.documentElement.scrollWidth > innerWidth,
            headings: element.querySelectorAll("h1,h2,h3").length,
            bold: element.querySelectorAll("strong").length,
            listPadding: list ? getComputedStyle(list).paddingInlineStart : null,
            quoteBorder: quote ? getComputedStyle(quote).borderInlineStartWidth : null };
        });
        assert.equal(metrics.dir, "rtl");
        assert.equal(metrics.direction, "rtl");
        assert(["right", "start"].includes(metrics.align));
        assert(metrics.x >= 0 && metrics.right <= width + 1 && metrics.width > 250);
        assert.equal(metrics.overflow, false);
        // Real articles need not contain emphasis; the fixture E2E suite
        // verifies bold/italic/list/quote semantics independently of content.
        assert(metrics.headings > 0);
        if (metrics.listPadding) assert(parseFloat(metrics.listPadding) > 0);
        if (metrics.quoteBorder) assert(parseFloat(metrics.quoteBorder) > 0);
        assert.deepEqual(pageErrors, []);
        const name = `hebrew-${width}-${theme}.png`;
        await page.screenshot({ path: join(output, name), animations: "disabled" });
        results.push({ width, height: 844, theme, screenshot: name, metrics, mode: credential ? "real-read" : "fixture" });
      } finally { await context.close(); }
    }
  }
  await writeFile(join(output, "visual-results.json"), JSON.stringify({ source: { repo: fixture.repo, ref: fixture.ref, path: fixture.path, sha: fixture.sha, head: fixture.head }, results, reads }, null, 2));
  console.log(`PASS: ${results.length} production-browser captures; ${reads.length} ref-scoped reads; ${credential ? "real GitHub content" : "fixture content"}`);
} finally { await browser.close(); }
