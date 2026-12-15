/** @prose
 * # Docs nav tests
 *
 * The docs linked in the bar. A `nav` list in `docs/README.md` sets their order, and without one
 * every doc is linked in alphabetical order. A folder in the list links its page. Names that
 * aren't docs or folders are skipped, with a warning.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { docsNav, renderNav } from "../src/nav.js";
import type { Warning } from "../src/place.js";

let root: string;
afterEach(() => rmSync(root, { recursive: true, force: true }));

function repo(readme: string | null): string[] {
  root = mkdtempSync(join(tmpdir(), "prose-nav-"));
  mkdirSync(join(root, "docs"));
  if (readme !== null) writeFileSync(join(root, "docs/README.md"), readme);
  const files = ["docs/usage.md", "docs/design.md", "docs/getting-started.md", "docs/deep/x.md"];
  return readme === null ? files : ["docs/README.md", ...files];
}

describe("docsNav", () => {
  it("warns when docs/README.md's metadata can't be read, and lists every doc", () => {
    const files = repo("---\nnav:\n  - usage.md\n---\n# Docs\n");
    const warnings: Warning<string>[] = [];
    expect(docsNav(root, files, warnings).map((item) => item.label)).toEqual([
      "Design",
      "Getting started",
      "Usage",
    ]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ path: "docs/README.md", line: 3 });
    expect(warnings[0]!.code).toMatch(/^metadata/);
    expect(warnings[0]!.message).toMatch(/, so the bar lists every doc in alphabetical order$/);
  });

  it("follows the nav list in docs/README.md, skipping and warning about a name that isn't a doc", () => {
    const files = repo("---\nnav: [usage.md, missing.md, design.md, /quality]\n---\n# Docs\n");
    const warnings: Warning<string>[] = [];
    expect(docsNav(root, files, warnings)).toEqual([
      { path: "docs/usage.md", label: "Usage" },
      { path: "docs/design.md", label: "Design" },
    ]);
    expect(warnings.map((w) => [w.code, w.line, w.column, w.message])).toEqual([
      [
        "nav-missing",
        2,
        17,
        "nav lists missing.md, which isn't a doc or a folder in docs/, so the bar skips it",
      ],
      [
        "nav-missing",
        2,
        40,
        "nav lists /quality, which isn't a doc or a folder in docs/, so the bar skips it",
      ],
    ]);
  });

  it("links a folder in the nav list to its page, with or without its slash", () => {
    const files = repo("---\nnav: [deep/, usage.md, deep, deep/x.md, empty/]\n---\n# Docs\n");
    const warnings: Warning<string>[] = [];
    expect(docsNav(root, files, warnings)).toEqual([
      { path: "docs/deep/", label: "Deep" },
      { path: "docs/usage.md", label: "Usage" },
      { path: "docs/deep/", label: "Deep" },
    ]);
    expect(warnings.map((w) => w.message)).toEqual([
      "nav lists deep/x.md, which isn't a doc or a folder in docs/, so the bar skips it",
      "nav lists empty/, which isn't a doc or a folder in docs/, so the bar skips it",
    ]);
  });

  it("pins every doc in docs/, alphabetically, with no README or no list in it", () => {
    const labels = (files: string[]) => docsNav(root, files).map((item) => item.label);
    expect(labels(repo(null))).toEqual(["Design", "Getting started", "Usage"]);
    rmSync(root, { recursive: true, force: true });
    expect(labels(repo("# Docs\n\nNo metadata.\n"))).toEqual([
      "Design",
      "Getting started",
      "Usage",
    ]);
  });

  it("links the docs in the bar, the current one marked, and nothing without docs", () => {
    const html = renderNav([{ path: "docs/design.md", label: "Design" }], "docs/design.md");
    expect(html).toContain(
      '<nav class="docs" id="docs" popover aria-label="Docs"><a href="/docs/design.md" aria-current="page">Design</a></nav>',
    );
    expect(html).toContain('popovertarget="docs"');
    expect(renderNav([], "")).toBe("");
  });

  it("marks a folder on its own page and on the pages in it", () => {
    const nav = [{ path: "docs/areas/", label: "Areas" }];
    expect(renderNav(nav, "docs/areas/")).toContain('aria-current="page">Areas');
    expect(renderNav(nav, "docs/areas/ui.md")).toContain('aria-current="true">Areas');
    expect(renderNav(nav, "docs/design.md")).not.toContain("aria-current");
  });
});
