import { expect, test, type Page } from "@playwright/test";

const repo = "aharonyaircohen/digital-reality-source";
const ref = "content/four-worlds-post-draft";
const path = "content/posts/four-worlds-big-picture/post.md";
// Test content reuses the established Hebrew text fixture, never product UI copy.
const hebrew = "<details>\n<summary>שלום עולם</summary>\n\nשלום עולם\n\n</details>\n\n# שלום עולם\n\n**שלום** *עולם*\n\n- שלום\n- עולם\n\n1. שלום\n2. עולם\n\n> שלום עולם";
const href = (filePath = path, branch = ref) => `/?${new URLSearchParams({ repo, ...(branch ? { ref: branch } : {}), path: filePath })}`;

async function installFixture(page: Page, signedIn = true) {
  const requests: Record<string, unknown>[] = [];
  await page.addInitScript(({ signedIn }) => {
    if (signedIn) localStorage.setItem("kody-files-token", "fixture-token");
    localStorage.setItem("kody-files-repository", "octocat/other");
  }, { signedIn });
  await page.route("**/api/auth/token", (route) => route.fulfill({ json: { login: "octocat" } }));
  await page.route("**/api/repos", (route) => route.fulfill({ json: { repositories: [
    { owner: "octocat", repo: "other", fullName: "octocat/other", private: false },
    { owner: "aharonyaircohen", repo: "digital-reality-source", fullName: repo, private: false },
  ] } }));
  await page.route("**/api/repository", (route) => {
    const request = route.request().postDataJSON();
    return route.fulfill(request.ref === "missing-ref"
      ? { status: 404, json: { error: "Not found" } }
      : { json: { repository: { owner: "aharonyaircohen", repo: "digital-reality-source", fullName: repo, private: false, defaultBranch: "main" } } });
  });
  await page.route("**/api/files", (route) => {
    const input = route.request().postDataJSON();
    requests.push(input);
    const files = [path, "second.md"];
    const content = input.path === "second.md" ? "# Second file" : hebrew;
    let result: unknown = null;
    if (input.op === "listDir") {
      const prefix = input.path ? `${input.path}/` : "";
      const children = [...new Set(files.filter((file) => file.startsWith(prefix)).map((file) => file.slice(prefix.length).split("/")[0]))];
      result = children.map((name) => ({ name, path: `${prefix}${name}`, type: files.includes(`${prefix}${name}`) ? "file" : "dir", size: 100, sha: "blob" }));
      if (input.path === "missing.md") return route.fulfill({ status: 404, json: { error: "File not found" } });
    } else if (input.op === "readFile" && files.includes(input.path)) {
      result = { path: input.path, sha: "blob", size: Buffer.byteLength(content), content,
        base64Content: Buffer.from(content).toString("base64"), isBinary: false, encoding: "base64" };
    } else if (input.op === "search") {
      result = { results: [{ path, snippet: hebrew, lineInFragment: 1, url: "https://github.com/example" }], total: 1 };
    } else if (input.op === "history") result = [];
    return route.fulfill({ json: { result } });
  });
  return requests;
}

for (const width of [390, 1280]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`Hebrew deep link previews on ${width}px ${scheme} with read-only ref`, async ({ page }, testInfo) => {
      const requests = await installFixture(page);
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(href());
      await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
      await expect(page.locator(".prose")).toHaveAttribute("dir", "rtl");
      await expect(page.locator(".prose strong")).toHaveText("שלום");
      await expect(page.locator(".prose em")).toHaveText("עולם");
      await expect(page.locator(".prose ul li")).toHaveCount(2);
      await expect(page.locator(".prose ol li")).toHaveCount(2);
      await expect(page.locator(".prose blockquote")).toContainText("שלום עולם");
      expect(await page.locator(".prose").evaluate((element) => getComputedStyle(element).textAlign)).toBe("start");
      await expect(page.getByRole("status").filter({ hasText: "Read-only" })).toContainText(ref);
      await expect(page.getByRole("status").filter({ hasText: "Read-only" })).toContainText("Read-only");
      await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Edit mode" })).toHaveCount(0);
      expect(requests.length).toBeGreaterThan(0);
      expect(requests.every((input) => input.ref === ref && input.repo === "digital-reality-source")).toBe(true);
      expect(await page.evaluate(() => localStorage.getItem("kody-files-repository"))).toBe(repo);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`hebrew-${width}-${scheme}.png`), fullPage: true });
    });
  }
}

test("continues the exact target after token entry and restores files with Back/Forward", async ({ page }) => {
  await installFixture(page, false);
  await page.goto(href());
  await page.getByLabel("GitHub token").fill("fixture-token");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
  expect(new URL(page.url()).searchParams.get("repo")).toBe(repo);
  expect(new URL(page.url()).searchParams.get("ref")).toBe(ref);
  await page.getByText("second.md", { exact: true }).first().click();
  await expect(page.locator(".prose h1")).toHaveText("Second file");
  expect(new URL(page.url()).searchParams.get("path")).toBe("second.md");
  await page.goBack();
  await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
  await page.goForward();
  await expect(page.locator(".prose h1")).toHaveText("Second file");
  expect(page.url()).not.toContain("fixture-token");
});

test("path-only markdown defaults to preview on an editable default branch", async ({ page }) => {
  await installFixture(page);
  await page.goto("/?path=second.md");
  await expect(page.locator(".prose h1")).toHaveText("Second file");
  await expect(page.getByRole("button", { name: "View mode" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Edit mode" })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("repo")).toBe("octocat/other");
});

test("friendly invalid repo/ref/path errors prevent unsafe reads", async ({ page }) => {
  const requests = await installFixture(page);
  await page.goto("/?repo=../bad&path=../secret");
  await expect(page.getByRole("alert").first()).toContainText("invalid");
  expect(requests).toHaveLength(0);
  await page.goto(href(path, "missing-ref"));
  await expect(page.getByRole("alert").first()).toContainText("Could not open");
  expect(requests).toHaveLength(0);
  await page.goto(href("missing.md"));
  await expect(page.getByText("File not found").first()).toBeVisible();
});


test("search and history retain the selected ref and disable mutation menu items", async ({ page }) => {
  const requests = await installFixture(page);
  await page.goto(href());
  await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect.poll(() => requests.some((input) => input.op === "history" && input.ref === ref)).toBe(true);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "More file actions" }).click();
  for (const name of ["Upload", "New file", "New folder", "Delete", "Rename", "Duplicate"]) {
    await expect(page.getByRole("menuitem", { name, exact: true })).toHaveCount(0);
  }
  await page.getByRole("menuitem", { name: "Search", exact: true }).click();
  await page.getByPlaceholder("Search code...").fill("שלום");
  await expect.poll(() => requests.some((input) => input.op === "search" && input.ref === ref)).toBe(true);
  await expect(page.getByText("1 result", { exact: true })).toBeVisible();
});

test("repository selection clears ref/path and Back restores the linked context", async ({ page }) => {
  await installFixture(page);
  await page.goto(href());
  await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
  await page.getByRole("button", { name: "Repository", exact: true }).click();
  await page.getByRole("option", { name: "other", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Read-only" })).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get("repo")).toBe("octocat/other");
  expect(new URL(page.url()).searchParams.has("ref")).toBe(false);
  expect(new URL(page.url()).searchParams.has("path")).toBe(false);
  await page.goBack();
  await expect(page.getByRole("status").filter({ hasText: "Read-only" })).toContainText(ref);
  await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
});


test("opens an accessible public repository absent from the affiliation list", async ({ page }) => {
  await installFixture(page);
  await page.route("**/api/repos", (route) => route.fulfill({ json: { repositories: [
    { owner: "octocat", repo: "other", fullName: "octocat/other", private: false },
  ] } }));
  await page.goto(href());
  await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
  await expect(page.getByRole("button", { name: "Repository", exact: true })).toContainText("digital-reality-source");
  expect(await page.evaluate(() => localStorage.getItem("kody-files-repository"))).toBe(repo);
});

for (const unavailableRepo of ["acme/unavailable", repo]) {
  test(`Back preserves an unavailable target in ${unavailableRepo} without stale file reads`, async ({ page }) => {
    const requests = await installFixture(page);
    const unavailable = `/?${new URLSearchParams({ repo: unavailableRepo, ref: "missing-ref", path: "other.md" })}`;
    await page.goto(unavailable);
    await expect(page.getByRole("alert").first()).toContainText("Could not open");
    await page.evaluate((next) => {
      window.History.prototype.pushState.call(window.history, null, "", next);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, href());
    await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
    // The preview can render before the tree finishes loading its parent.
    // Drain those valid reads before measuring reads caused by navigation.
    await page.waitForLoadState("networkidle");
    const readCount = requests.length;
    await page.goBack();
    await expect(page.getByRole("alert").first()).toContainText("Could not open");
    expect(new URL(page.url()).searchParams.get("repo")).toBe(unavailableRepo);
    expect(new URL(page.url()).searchParams.get("ref")).toBe("missing-ref");
    expect(new URL(page.url()).searchParams.get("path")).toBe("other.md");
    expect(requests.slice(readCount)).toEqual([]);
    await page.goForward();
    await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
    expect(requests.slice(readCount).every((input) => input.repo === "digital-reality-source" && input.ref === ref)).toBe(true);
  });
}

test("cross-repository Back/Forward waits for the matching validated repo and ref", async ({ page }) => {
  const requests = await installFixture(page);
  await page.route("**/api/repository", async (route) => {
    const input = route.request().postDataJSON();
    await new Promise((resolve) => setTimeout(resolve, 80));
    return route.fulfill({ json: { repository: {
      owner: input.owner, repo: input.repo, fullName: `${input.owner}/${input.repo}`, private: false, defaultBranch: "main",
    } } });
  });
  await page.goto(href());
  await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
  const second = `/?${new URLSearchParams({ repo: "acme/second", ref: "another-branch", path: "second.md" })}`;
  await page.waitForLoadState("networkidle");
  let readCount = requests.length;
  await page.evaluate((next) => {
    window.History.prototype.pushState.call(window.history, null, "", next);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, second);
  await expect(page.locator(".prose h1")).toHaveText("Second file");
  expect(requests.slice(readCount).every((input) => input.repo === "second" && input.ref === "another-branch")).toBe(true);
  await page.waitForLoadState("networkidle");
  readCount = requests.length;
  await page.goBack();
  await expect(page.locator(".prose h1")).toHaveText("שלום עולם");
  expect(new URL(page.url()).searchParams.get("repo")).toBe(repo);
  expect(requests.slice(readCount).every((input) => input.repo === "digital-reality-source" && input.ref === ref)).toBe(true);
  await page.waitForLoadState("networkidle");
  readCount = requests.length;
  await page.goForward();
  await expect(page.locator(".prose h1")).toHaveText("Second file");
  expect(new URL(page.url()).searchParams.get("repo")).toBe("acme/second");
  expect(requests.slice(readCount).every((input) => input.repo === "second" && input.ref === "another-branch")).toBe(true);
});
