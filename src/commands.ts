/** @prose
 * # `prose [<dir>]`
 *
 * The command. `prose` serves a repository and opens it in the browser. `prose build` writes the
 * same pages as static files, for any host to serve. `prose check` fails on what the text gets
 * wrong, so CI can stop a merge ([warnings.ts](warnings.ts)). There's no config.
 *
 * `prose rules` prints the rules it checks for, from the docs this version shipped with
 * ([rules.ts](rules.ts)). `prose outline` prints the repository's map
 * ([outline.ts](outline.ts)). `prose help` prints the commands from the same docs, where
 * each is stated once, and a test holds each command below to it.
 *
 * `check` reads the working tree, as `prose .` does, not the commit a build publishes. So it never
 * warns about uncommitted changes, or about where a build would go. It always ends with how many
 * files it read, and how many `.gitattributes` left out. A skip is never silent, and a wrong
 * folder doesn't pass as clean. Before that, it counts what it found by code, so a reader sees the
 * shape of a long list without tallying it. Then a line names
 * `prose rules <code>`, so an agent that meets a code learns where its rule is.
 *
 * The flags are only the few a person would reach for. They set the port, skip opening the
 * browser, and say where a build goes ([build.ts](build.ts)). What each page shows is in
 * [reading](../docs/reading.md).
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { markz, printHelp, printOne, printRules, write } from "@amitkaps/markz/rules";
import { outline } from "./outline.js";
import { MORE, proseCommands, sets, short } from "./rules.js";
import { projectFiles } from "./tree.js";
import { formatWarning, type Warning } from "./place.js";
import { checkedCount, contentWarnings, unchecked, type WarningCode } from "./warnings.js";

const help = (): string => printHelp(proseCommands())!;

/** Help and rules, in colour in a terminal and as Markdown anywhere else, as markz writes them.
 *  prose's commands are the usages it colours. */
const show = (markdown: string): void =>
  write(
    markdown,
    proseCommands().commands.map((c) => c.label),
  );

function version(): string {
  const file = new URL("../package.json", import.meta.url);
  const pkg: unknown = JSON.parse(readFileSync(file, "utf-8"));
  if (pkg && typeof pkg === "object" && "version" in pkg && typeof pkg.version === "string") {
    return pkg.version;
  }
  throw new Error(`${file.pathname} has no version`);
}

/** `prose: warning: docs/x.md:3:5: reference-link: …`, on stderr. */
function report(w: Warning<WarningCode>): void {
  process.stderr.write(`${formatWarning(w)}\n`);
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** `prose: by code: joining-semicolon 3, joining-colon 1`, most first, so a long list reads at a
 *  glance without counting it. One finding needs no summary. */
function byCode(found: Warning<string>[]): string {
  if (found.length < 2) return "";
  const counts = new Map<string, number>();
  for (const w of found) counts.set(w.code, (counts.get(w.code) ?? 0) + 1);
  const ranked = [...counts].sort(([a, m], [b, n]) => n - m || a.localeCompare(b));
  return `prose: by code: ${ranked.map(([code, n]) => `${code} ${n}`).join(", ")}\n`;
}

const RULES = "prose: `prose rules <code>` says what a code asks for\n";

/** @prose
 * # `prose style`
 *
 * Retired, since its advice is part of `prose check` now ([style.ts](style.ts)). CI that a release
 * of craftz wrote still runs it, so it says where the advice went and passes, whatever it's given,
 * until craftz takes this release.
 */
const STYLE_MOVED = "prose: style is part of `prose check` now, which fails on what it finds\n";

/** How many files a command read, and how many `.gitattributes` left out, so a skip is never
 *  silent. */
function readCount(root: string, files: string[], skipped: Set<string>, verb: string): string {
  const { checked, left } = checkedCount(root, files, skipped);
  return `${count(checked, "file")} ${verb}${left ? `, ${left} left out by .gitattributes` : ""}`;
}

function openBrowser(url: string): void {
  const command =
    process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    spawn(command, args, { stdio: "ignore", detached: true })
      .on("error", () => {})
      .unref();
  } catch {
    // No browser to open is fine: the URL is printed.
  }
}

/** @prose
 * # Loading only what a command runs
 *
 * `build` and `serve` load their modules when they run, not at start. The server imports
 * `node:http`, whose loading pulls in Node's fetch, a third of a command's start. So `check`,
 * `rules` and `help` start without it.
 */
type Flags = { dir: string; port: number; open: boolean; out?: string };

/** The flags of `prose`, `build` and `check`, or what `-h` or `-v` asks to print in their place. */
function flags(argv: string[], building: boolean): Flags | "help" | "version" {
  const given: Flags = { dir: ".", port: 1234, open: true };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (asksHelp(arg)) return "help";
    if (arg === "-v" || arg === "--version") return "version";
    const value = () => (arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : argv[++i]);
    if (arg === "--no-open") given.open = false;
    else if (building && (arg === "--out" || arg.startsWith("--out="))) {
      const out = value();
      if (!out) throw new Error("--out needs a folder");
      given.out = out;
    } else if (arg === "--port" || arg.startsWith("--port=")) given.port = port(value());
    else if (arg.startsWith("-")) throw new Error(`Unknown option ${arg}\n\n${help()}`);
    else given.dir = arg;
  }
  return given;
}

function port(given: string | undefined): number {
  const n = Number(given);
  if (!Number.isInteger(n) || n < 0 || n > 65535) {
    throw new Error(`--port needs a number from 0 to 65535, not ${given ?? "nothing"}`);
  }
  return n;
}

const asksHelp = (arg: string | undefined) => arg === "-h" || arg === "--help";

/** The one argument a command takes, or none. */
function one(argv: string[], command: string, what: string): string | undefined {
  const [given, ...rest] = argv;
  if (rest.length || given?.startsWith("-"))
    throw new Error(`prose ${command} takes one ${what}\n\n${help()}`);
  return given;
}

function helpCommand(argv: string[]): void {
  const [name, ...rest] = argv;
  const printed = rest.length ? undefined : printHelp(proseCommands(), name);
  if (printed === undefined) throw new Error(`prose has no command \`${argv.join(" ")}\``);
  show(printed);
}

function outlineCommand(argv: string[]): void {
  if (asksHelp(argv[0])) return show(help());
  const given = one(argv, "outline", "folder");
  process.stdout.write(outline(resolve(given ?? ".")));
}

function rules(argv: string[]): void {
  if (asksHelp(argv[0])) return show(help());
  const code = one(argv, "rules", "code");
  const printed =
    code === "markz"
      ? printRules([markz])
      : code
        ? printOne(sets(), code)
        : `${printRules(short())}\n${MORE}`;
  if (printed === undefined) throw new Error(`prose and markz state no \`${code}\``);
  show(printed);
}

async function buildCommand({ dir, out }: Flags): Promise<void> {
  const { build } = await import("./build.js");
  const built = await build(dir, { out });
  built.warnings.forEach(report);
  process.stdout.write(`prose: ${built.pages} pages from ${built.version}\n  ${built.out}\n`);
}

function check({ dir }: Flags): void {
  const root = resolve(dir);
  const files = projectFiles(root);
  const skipped = unchecked(root, files);
  const warnings = contentWarnings(root, files, skipped);
  warnings.forEach(report);
  const read = readCount(root, files, skipped, "checked");
  if (!warnings.length) return void process.stdout.write(`prose: ${read}\n`);
  // A folder's warning, like a missing README, is on its path with a trailing slash.
  const paths = [...new Set(warnings.map((w) => w.path))];
  const folders = paths.filter((p) => p?.endsWith("/")).length;
  const where = [
    paths.length - folders ? count(paths.length - folders, "file") : "",
    folders ? count(folders, "folder") : "",
  ]
    .filter(Boolean)
    .join(" and ");
  process.stderr.write(byCode(warnings) + RULES);
  process.stderr.write(`prose: ${count(warnings.length, "warning")} in ${where}, of ${read}\n`);
  process.exitCode = 1;
}

async function serveCommand({ dir, port, open }: Flags): Promise<void> {
  const { serve } = await import("./server.js");
  const served = await serve(resolve(dir), { port });
  process.stdout.write(`prose: ${resolve(dir)}\n  ${served.url}\n`);
  if (open) openBrowser(served.url);
}

const ONE_ARGUMENT: Record<string, (argv: string[]) => void> = {
  style: () => void process.stdout.write(STYLE_MOVED),
  help: helpCommand,
  outline: outlineCommand,
  rules,
};

const ON_A_FOLDER: Record<string, (given: Flags) => void | Promise<void>> = {
  build: buildCommand,
  check,
};

/** The commands `main` runs, `serve` when none is named, which a test holds to usage's. */
export const COMMANDS = [...Object.keys(ONE_ARGUMENT), ...Object.keys(ON_A_FOLDER), "serve"];

/** Runs the command `argv` names, as `prose` is given it. */
export async function main(argv: string[]): Promise<void> {
  const [first = "", ...rest] = argv;
  const command = ONE_ARGUMENT[first];
  if (command) return command(rest);
  const onFolder = ON_A_FOLDER[first];
  const given = flags(onFolder ? rest : argv, first === "build");
  if (given === "help") return show(help());
  if (given === "version") return void process.stdout.write(`${version()}\n`);
  await (onFolder ?? serveCommand)(given);
}
