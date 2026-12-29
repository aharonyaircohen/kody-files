# File workspace design contract

## Scope and visual language

This feature extends the existing workspace; it does not redesign it. Keep the warm off-white light background, white cards, muted brown text and purple primary actions, and the existing navy dark surfaces and purple accents. `src/app/styles.css` remains the single source for semantic color and typography tokens. Use `background`, `foreground`, `muted`, `muted-foreground`, `border`, and `primary` utilities rather than introducing a second palette.

Preserve Assistant and the system font fallback. Existing heading tokens are 24/20/18/16px; body prose stays at the existing base size with relaxed line height. Use the established 4px spacing scale, existing rounded controls, separators, menus and split-pane layout. Do not introduce Hebrew UI copy. Hebrew text in tests is content, never interface labels.

## Workspace address and continuation

The canonical address is `/?repo=<encoded-owner/name>&ref=<encoded-branch-tag-or-sha>&path=<encoded-repository-relative-path>`. `ref` and `path` are optional; old `?path=` links continue to use the saved repository. Canonicalization adds the selected repository. Credentials never belong in the address, query cache identity, or logs.

Validate the address before any target reads. Reject duplicate identity parameters, invalid repository identities or Git refs, absolute paths, traversal (including nested encoded traversal), backslashes and control characters. Normalize repeated/trailing folder separators. Build URLs with URLSearchParams, not concatenated user strings, and always navigate to the local root route.

After authentication, a linked repository takes precedence over local storage. Resolve it directly against GitHub: public accessible repositories need not appear in the user's affiliations. Validate an explicit ref before mounting the file workspace. Persist the successfully selected repository using the existing storage key. Invalid links/access failures leave the authentication or repository screen with a friendly English error, never silently select another repository.

A resolved repository records the requested repo/ref pair that was validated. During render, file transport mounting and URL canonicalization require that pair to match the current request; an effect clearing stale state is insufficient. Unavailable history entries retain their original address and cause no file reads against the previous context.

The host owns repo/ref browser history; FilesPage retains provider-neutral path navigation. Paths pushed by FilesPage pass through the host's address builder. Browser Back/Forward restores the entire repo/ref/path context and remounts the workspace to clear transient editor/search state, including when returning to the original initial path. Repository selection pushes a new root context and clears ref/path. Copying the address therefore shares the selected context.

## Read and mutation boundary

Decision: **every explicitly supplied ref is read-only**, even if its name equals the current default branch. This conservative policy avoids tag/branch ambiguity, default-branch changes, stale permission decisions, and accidental writes to HEAD. To edit, select the repository's default context without `ref`. Existing default-context writes are unchanged.

A shared ref policy removes all six mutation capabilities from both browser and GitHub transports: write, delete, folder creation, upload, move and duplicate. The existing capability-driven workspace hides those unavailable controls and disables drag/drop upload. A separate API guard rejects every mutation carrying a ref with HTTP 403, even if a client forges the request. Direct binary upload also checks the ref before reading bytes or contacting GitHub. This is a context guard, not a replacement for GitHub token permissions.

Directory listings, content, previews and commit history carry the ref. Historical comparison reads use the selected commit version; history candidates originate from the selected ref. Cache identity includes repo and ref. External GitHub links encode the actual ref rather than linking to HEAD.

GitHub code search indexes only the default branch. Explicit-ref search instead resolves the ref to one commit, recursively lists its tree, and searches file contents from that commit with batches of five. Search is literal text/path search, not GitHub's query language. To bound API cost it excludes symlinks and files over 256 KB, rejects truncated trees and more than 200 eligible files, and never falls back to default-branch results. These limits are deliberate; browsing still works for larger repositories.

## Ref indicator and responsive behavior

Show an always-visible status strip above the workspace for explicit refs, with the existing GitBranch icon, `Ref: <name>` and `Read-only`. Use semantic muted surface/text and border tokens. At 390px, truncate only the ref text (full name remains in the title attribute); keep the status label visible. This separate compact strip protects the existing repository/theme/account toolbar from overflow. At 1280px preserve the split tree and file layout. Keep the workspace's existing mobile file-panel toggle and focus behavior.

## Markdown and RTL contract

The application opens Markdown in rendered preview by default on both writable default contexts and read-only refs. Editing remains an explicit action only when the transport permits it.

Markdown direction is determined from prose, ignoring HTML tag names, frontmatter, fenced code and link destinations. This matters for PR27's article, which begins with a `<details><summary>` block: the Latin tag name must not make Hebrew prose LTR. Set explicit `dir=rtl` for Hebrew prose and use logical `text-start`, list padding and blockquote start borders. Headings, emphasis, ordered/unordered lists and quotes inherit the content direction; application navigation remains English LTR. Keep the existing ReactMarkdown/remark-gfm render pipeline, sanitization and link handling; raw HTML remains untrusted.

## Verification and release ownership

Vitest covers validation, credential-free serialization, metadata access, ref transport reads, all mutation guard paths, snapshot search, and Markdown direction. Playwright fixtures cover token continuation, saved repository precedence, invalid targets, default preview, repo changes, browser history, search/history transport context and Hebrew semantics at 390x844 and 1280x844 in light/dark. The CI fixture command includes both the existing files suite and the deep-link suite.

Writer: fresh Codex executing engineer (authorized fallback after two failed OpenCode attempts). The main agent owns independent visual acceptance, independent security/code review, PR creation and CI observation. No self-review verdict is provided. No push, merge, deployment or external notification is part of the writer's work.

The release workflow runs on annotated `v*.*.*` tag pushes, verifies the tag/package version and ancestry on main, then publishes a GitHub release. A merge to main runs CI, but does not itself trigger that tag-based release workflow. The repository documents Vercel Git integration as deployment on push; the live Vercel project's production-branch settings must be verified independently before stating that a merge deploys production.
