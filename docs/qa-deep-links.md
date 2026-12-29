# Deep-link QA runner steps

Run from the existing repository with Node 24 and `corepack pnpm`.

1. Run lint, typecheck, unit tests and a local production build.
2. Start the production app on an unused local port. Run `BASE_URL=http://localhost:<port> pnpm exec playwright test tests/e2e/deep-links.spec.ts`. When needed, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an installed Chrome binary; CI uses Playwright Chromium.
3. The suite asserts rendered Markdown, explicit RTL, headings, bold, italic, lists, quotes, ref badge, unavailable mutations and absence of horizontal document overflow at 390x844 and 1280x844 in both themes. Screenshots are written under `test-results/deep-links-*/hebrew-*.png`.
4. Exercise token entry with an old saved repository. The linked target must win after authentication, and browser Back/Forward must restore file and repository/ref context.
5. Search and open history. Confirm every `/api/files` read carries the active ref; forged mutation API requests carrying a ref must return 403. No upload request may reach GitHub from the read-only UI.
6. Check a public accessible linked repository absent from affiliations, an unavailable repository/ref, a missing path and traversal input. Invalid targets must not fall back to the saved repository.
7. Independently inspect the actual target: `/?repo=aharonyaircohen%2Fdigital-reality-source&ref=content%2Ffour-worlds-post-draft&path=content%2Fposts%2Ffour-worlds-big-picture%2Fpost.md`. Its initial HTML details/summary markup must not force LTR. Never expose the user token in screenshots, URLs or logs.

The main agent registers/runs these steps with `/srv/ops/qa` and owns independent visual acceptance and review. Writer fixtures are implementation evidence, not an independent review verdict.

For the installed local production visual runner, use:

```bash
DEEP_LINK_FIXTURE=/absolute/path/to/target.json \
DEEP_LINK_REAL=1 OUT_DIR=/absolute/path/to/shots \
node /srv/ops/qa/kody-files-deep-link.cjs
```

The credential-free JSON snapshot contains `repo`, `ref`, `path`, `sha`, and `content` (optionally `head`). Resolve the current PR head and obtain the file read-only before capture; never commit private content snapshots. The runner uses a synthetic browser token and keeps the existing host `gh` credential inside Node for real local API reads. It refuses non-loopback hosts and write operations, checks the observed blob SHA, and records four screenshots plus layout/read evidence. Omit `DEEP_LINK_REAL` to use the snapshot as an offline fixture. Set `PLAYWRIGHT_BROWSERS_PATH` when using a repository-local browser installation.
