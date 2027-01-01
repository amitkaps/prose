/** @prose
 * # `prose outline`
 *
 * Prints the repository as a tree with each file's summary, so whoever wants the whole map sees it
 * in one read. Docs, config and source are all in it, since a config file's summary says what it's
 * for as much as a module's does.
 *
 * It's printed when asked for and never written, so no copy of the summaries can go stale
 * ([design](../docs/design.md#the-outline)).
 */
import { dirname, posix } from "node:path";
import { fileToNode, isSource, projectFiles } from "./tree.js";
import { unchecked } from "./warnings.js";

const HEAD = `# Outline

Every file in this repository, with the first paragraph of its prose.
`;

/** @prose
 * # What the outline holds
 *
 * Every file git would track, as the tree does, less what `.gitattributes` leaves out of `prose
 * check`, like fixtures. A folder's line carries its `README.md`'s summary, as the tree does, so
 * the README has no line of its own. A file with no summary, like `LICENSE` or a lockfile, is
 * listed by name, so the tree is whole.
 */
export function outline(root: string): string {
  const all = projectFiles(root);
  const skipped = unchecked(root, all);
  const files = all.filter((f) => !skipped.has(f));
  const listed = new Set(files);
  const lines: string[] = [];
  const folders = new Set<string>();
  for (const file of files) {
    const parts = file.split("/");
    for (let depth = 1; depth < parts.length; depth++) {
      const folder = parts.slice(0, depth).join("/");
      if (folders.has(folder)) continue;
      folders.add(folder);
      const readme = `${folder}/README.md`;
      const about = listed.has(readme) ? summaryOf(root, readme) : "";
      lines.push(line(depth - 1, `${parts[depth - 1]}/`, about));
    }
    if (parts.length > 1 && parts.at(-1) === "README.md") continue;
    lines.push(line(parts.length - 1, parts.at(-1)!, summaryOf(root, file)));
  }
  return `${HEAD}\n${lines.join("\n")}\n`;
}

function line(depth: number, name: string, about: string): string {
  return `${"  ".repeat(depth)}- ${name}${about ? `: ${about}` : ""}`;
}

/** A file's summary on one line, with its links made relative to the root, or "" with none. */
function summaryOf(root: string, file: string): string {
  if (!isSource(root, file)) return "";
  const { summary } = fileToNode(root, file);
  if (summary === "undocumented") return "";
  return fromRoot(file, summary.replace(/\s+/g, " ").trim());
}

/** @prose
 * # Links from the root
 *
 * A summary's relative links are written from its own file, and the outline is read from the root. So
 * `[usage](usage.md)` in `docs/plan.md` becomes `[usage](docs/usage.md)`, and a bare `#anchor`
 * names its file. A link in inline code is rewritten too, which no summary has needed to avoid.
 */
function fromRoot(file: string, text: string): string {
  const dir = dirname(file);
  return text.replace(/\]\(([^)\s]+)\)/g, (whole, to: string) => {
    if (/^([a-z][a-z+.-]*:|\/)/i.test(to)) return whole;
    if (to.startsWith("#")) return `](${file}${to})`;
    return `](${posix.normalize(posix.join(dir, to))})`;
  });
}
