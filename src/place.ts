/** @prose
 * # A warning's place
 *
 * What a warning is, and how one found in a parsed text gets its file, line and column. A
 * Markdown file's lines are its own. A comment's are counted on from where its body starts.
 *
 * Every check reads these, so they import none of the checks. A warning names its codes, and the
 * full list of them is [warnings.ts](warnings.ts)'s.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse, type Document, type WarningCode as MarkzCode } from "@amitkaps/markz";
import { finding } from "@amitkaps/markz/rules";
import type { ProseComment } from "./parser.js";
import { extensionOf, fileToNode, isSource } from "./tree.js";

/** A finding in a file. */
export interface Warning<Code extends string> {
  code: Code;
  message: string;
  /** The form to write instead, as markz words it: a noun, like `inline links`. */
  instead?: string | undefined;
  /** The file, repo-relative. A warning about the build as a whole has none. */
  path?: string;
  line?: number;
  column?: number;
}

/** `prose: warning: docs/x.md:3:5: reference-link: reference link; write inline links`, one
 *  finding a line, as a compiler writes it, so an editor's terminal links the place. The line is
 *  markz's, so every tool built on it prints the same. */
export function formatWarning(w: Warning<string>): string {
  const { path: file, instead, ...rest } = w;
  return finding({
    tool: "prose",
    level: "warning",
    ...(file === undefined ? {} : { file }),
    ...(instead === undefined ? {} : { instead }),
    ...rest,
  });
}

/** The 1-based line and column of `offset` in `text`. */
export function position(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, offset);
  const lineStart = before.lastIndexOf("\n") + 1;
  return { line: before.split("\n").length, column: offset - lineStart + 1 };
}

/** A finding at an offset in the text it was found in, before it has a place in a file. */
export type Found<Code extends string> = Omit<Warning<Code>, "path" | "line" | "column"> & {
  start: number;
};

/** What to look for in a parsed text: markz's warnings, or how it reads. */
export type Finder<Code extends string> = (doc: Document) => Found<Code>[];

/** What markz can't read in a text. */
export function markzFindings(doc: Document): Found<MarkzCode>[] {
  return doc.warnings.map((w) => ({
    code: w.code,
    message: w.message,
    instead: w.instead || undefined,
    start: w.start,
  }));
}

/** A Markdown text's findings. The whole file is parsed, metadata included, so a line is the
 *  file's own. */
function inMarkdown<Code extends string>(path: string, source: string, finders: Finder<Code>[]) {
  const doc = parse(source);
  return finders
    .flatMap((find) => find(doc))
    .map(({ start, ...w }): Warning<Code> => ({ ...w, path, ...position(source, start) }));
}

/** A Markdown file's warnings. */
export function markdownWarnings(path: string, source: string): Warning<MarkzCode>[] {
  return inMarkdown(path, source, [markzFindings]);
}

/** @prose
 * # A comment's place in its file
 *
 * A comment's prose is its body, with the delimiters, the marker and each line's gutter taken
 * off. A body's lines are still the file's lines, one for one, from the first one with text.
 *
 * So a finding's line in the body is found in the file by counting on from there. Its column is
 * found by where the body's line sits in the file's, after its gutter.
 */
function inComments<Code extends string>(
  path: string,
  source: string,
  comments: ProseComment[],
  finders: Finder<Code>[],
): Warning<Code>[] {
  const lines = source.split("\n").map((line) => line.replace(/\r$/, ""));
  const found: Warning<Code>[] = [];
  for (const comment of comments) {
    const body = comment.body.split("\n");
    let start = position(source, comment.start).line - 1;
    while (start < lines.length && !lines[start]!.includes(body[0]!)) start++;
    const doc = parse(comment.body);
    for (const { start: offset, ...w } of finders.flatMap((find) => find(doc))) {
      const at = position(comment.body, offset);
      const line = lines[start + at.line - 1] ?? "";
      const text = body[at.line - 1] ?? "";
      const gutter = line.endsWith(text)
        ? line.length - text.length
        : Math.max(0, line.indexOf(text));
      found.push({ ...w, path, line: start + at.line, column: gutter + at.column });
    }
  }
  return found;
}

/** A source file's prose comments' warnings. */
export function commentWarnings(
  path: string,
  source: string,
  comments: ProseComment[],
): Warning<MarkzCode>[] {
  return inComments(path, source, comments, [markzFindings]);
}

/** One file's findings: a Markdown file's, or a source file's prose comments'. A file that isn't
 *  read for prose has none. The file is read and each text parsed once, and every finder walks the
 *  one tree, since a parse is most of a check's time. */
export function findInFile<Code extends string>(
  root: string,
  path: string,
  finders: Finder<Code>[],
): Warning<Code>[] {
  if (!isSource(root, path)) return [];
  if (extensionOf(path) === "md") {
    return inMarkdown(path, readFileSync(join(root, path), "utf-8"), finders);
  }
  const node = fileToNode(root, path);
  return inComments(path, node.source ?? "", node.comments ?? [], finders);
}
