/** @prose
 * # Warnings
 *
 * What a repository's text gets wrong, by file and line. markz reports what it can't read in a
 * Markdown text, like a reference link. prose adds its own, on how prose is put together
 * ([structure.ts](structure.ts)) and on prose that's missing ([presence.ts](presence.ts)).
 *
 * Each has a stable code, its place, what's wrong, and what to write instead
 * ([usage](../docs/usage.md#warnings)).
 *
 * prose adds its own on how the text reads too, its sentences, summaries and tasks
 * ([style.ts](style.ts)).
 *
 * `prose build` prints them, `prose check` fails on them, and `prose .` lists a page's own at its
 * foot ([cli.ts](cli.ts)). The text is parsed again for them, apart from rendering, so a page is
 * rendered the same whether or not anyone asks.
 */
import { execFileSync } from "node:child_process";
import type { WarningCode as MarkzCode } from "@amitkaps/markz";
import { docsNav } from "./nav.js";
import { findInFile, markzFindings, type Warning } from "./place.js";
import { isSource } from "./tree.js";
import {
  noProse,
  noReadme,
  shippedExports,
  undocumentedExports,
  PRESENCE_CODES,
  type PresenceCode,
} from "./presence.js";
import { STRUCTURE_CODES, structureWarnings, type StructureCode } from "./structure.js";
import { STYLE_CODES, textStyle, type StyleCode } from "./style.js";

/** prose's other codes, about the docs in the bar and the build. */
const OTHER_CODES = ["nav-missing", "uncommitted-changes", "unignored-build"] as const;

/** prose's own codes, each with a row in [usage](../docs/usage.md#warnings) that a test holds it
 * to. markz exports its own, and a test holds that none share a name. */
export const PROSE_CODES: readonly ProseCode[] = [
  ...STRUCTURE_CODES,
  ...PRESENCE_CODES,
  ...STYLE_CODES,
  ...OTHER_CODES,
];
export type ProseCode = StructureCode | PresenceCode | StyleCode | (typeof OTHER_CODES)[number];
export type WarningCode = MarkzCode | ProseCode;

/** What one run of the check knows of the repository: its files, the folders that hold them, each
 *  linked page's heading ids, the page each written id was first stated on, and the exports its
 *  package ships, each read once. */
export interface Run {
  files: Set<string>;
  folders: Set<string>;
  ids: Map<string, Set<string>>;
  stated: Map<string, string>;
  shipped?: Map<string, Map<string, number>>;
}

export function newRun(files: string[]): Run {
  // Every folder above a file, worked out once, since each file's links ask whether one exists.
  const folders = new Set(
    files.flatMap((f) =>
      f
        .split("/")
        .slice(0, -1)
        .map((_, i, parts) => parts.slice(0, i + 1).join("/")),
    ),
  );
  return { files: new Set(files), folders, ids: new Map(), stated: new Map() };
}

/** One file's warnings, markz's and prose's own, in the file's order. */
export function fileWarnings(root: string, path: string, run: Run): Warning<WarningCode>[] {
  run.shipped ??= shippedExports(root, run.files);
  return [
    ...noProse(root, path),
    ...findInFile(root, path, markzFindings),
    ...findInFile(root, path, textStyle),
    ...structureWarnings(root, path, run.files, run.folders, run.ids, run.stated),
    ...undocumentedExports(path, run.shipped, root),
  ].sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || (a.column ?? 0) - (b.column ?? 0));
}

/** @prose
 * # Text prose doesn't check
 *
 * A repository can hold text that isn't held to its rules, like fixtures or a corpus of other
 * projects' docs. `prose-unchecked` in `.gitattributes` says so, as linguist's attributes do, so
 * there's no config file. Such a file isn't checked, and its page still reads as any other.
 *
 * `linguist-vendored` and `linguist-generated` leave a file out too. They were the only way
 * before `prose-unchecked`, and they also hide a file from GitHub's languages. That suits copied-in code,
 * but not a repository's own tests. Outside a git repository, every file is checked.
 */
export function unchecked(repo: string, files: string[]): Set<string> {
  const marked = new Set<string>();
  if (files.length === 0) return marked;
  try {
    const out = execFileSync(
      "git",
      ["check-attr", "-z", "--stdin", "prose-unchecked", "linguist-vendored", "linguist-generated"],
      { cwd: repo, input: files.join("\0"), encoding: "utf-8", stdio: ["pipe", "pipe", "ignore"] },
    ).split("\0");
    for (let i = 0; i + 2 < out.length; i += 3) {
      if (["set", "true"].includes(out[i + 2]!)) marked.add(out[i]!);
    }
  } catch {
    // Not a git repository: nothing is marked.
  }
  return marked;
}

/** Every warning in a repository's text, in file order. The bar's own come first, and a markz
 *  warning they already name isn't repeated. The files are read from `root`, and their
 *  attributes from `repo`, which a build's export doesn't have. */
export function contentWarnings(
  root: string,
  files: string[],
  repo: string = root,
): Warning<WarningCode>[] {
  const found: Warning<WarningCode>[] = [];
  docsNav(root, files, found);
  const named = new Set(found.map((w) => `${w.path}:${w.line}:${w.code}`));
  const skipped = unchecked(repo, files);
  const run = newRun(files);
  const checked = files.filter((path) => !skipped.has(path));
  found.push(...noReadme(root, checked, run.files));
  for (const path of checked) {
    for (const w of fileWarnings(root, path, run)) {
      if (!named.has(`${w.path}:${w.line}:${w.code}`)) found.push(w);
    }
  }
  return found;
}

/** How many files `prose check` read, and how many `.gitattributes` left out, so a skip is
 *  never silent. Only files prose reads for prose count. */
export function checkedCount(
  root: string,
  files: string[],
  repo: string = root,
): { checked: number; left: number } {
  const readable = files.filter((path) => isSource(root, path));
  const left = unchecked(repo, readable).size;
  return { checked: readable.length - left, left };
}

/** One page's warnings on `prose .`, or `null` when `.gitattributes` leaves its file out. */
export function pageWarnings(
  root: string,
  path: string,
  files: string[],
): Warning<WarningCode>[] | null {
  return unchecked(root, [path]).has(path) ? null : fileWarnings(root, path, newRun(files));
}
