import { describe, expect, it } from "vitest";
import { resolveMarkdownDirection } from "@/shared/markdown/text-direction";

describe("Markdown prose direction", () => {
  it("ignores HTML tag names before Hebrew, as in the actual PR27 article", () => {
    expect(resolveMarkdownDirection("<details>\n<summary>שלום עולם</summary>\n\n</details>\n\n# שלום עולם")).toBe("rtl");
  });
  it("ignores frontmatter, fenced code and link destinations", () => {
    expect(resolveMarkdownDirection('---\ntitle: draft\n---\n```js\nconst x = 1;\n```\n# [שלום](https://example.test)')).toBe("rtl");
  });
  it("preserves English and neutral documents", () => {
    expect(resolveMarkdownDirection("# English")).toBe("ltr");
    expect(resolveMarkdownDirection("123 **456**")).toBe("auto");
  });
});
