/** @prose
 * # The toolchain
 *
 * One config for formatting, linting, tests and the build, all run through `vp`. There's no app
 * to build. The one plugin prepares the files the browser gets, for the build and the tests alike.
 *
 * Formatting and linting cover every file git tracks, the docs and READMEs included. Both
 * already skip what `.gitignore` lists, and oxfmt skips lockfiles.
 *
 * The one exception is `tests/fixtures/`. A fixture stands in for another project, with tabs and
 * single quotes, and a test checks that its code shows as written. Lint passes there today, but
 * skips it too, so a fixture can hold whatever code a test needs.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { defineConfig } from "vite-plus";
import { format } from "vite-plus/fmt";
import { lexJs } from "./src/lexer.js";

/** @prose
 * # The browser's files
 *
 * The files in `src/page/` are imported with `?built`, as text that's ready to send. Their
 * comments are stripped, since the prose is for the repository and the page needs only the code.
 * Then oxfmt formats them, so the page source reads cleanly in the browser. Nothing is minified
 * ([assets.ts](src/assets.ts)).
 *
 * JS comments are found by the lexer, so a `//` in a string or a regex stays. A removed comment
 * leaves a space, so two tokens can't run together. The bundler and the tests both load the files
 * through this plugin, so the tests check what ships.
 *
 * A Markdown file comes through as written, with nothing stripped or formatted. The command
 * prints [the agent rules](docs/usage.md#for-agents) from it ([rules.ts](src/rules.ts)).
 */
function stripComments(file: string, text: string): string {
  if (file.endsWith(".html")) return text.replace(/<!--[\s\S]*?-->\n?/g, "");
  if (file.endsWith(".css")) {
    // A string is matched first and kept, so a `/*` inside one isn't read as a comment.
    return text.replace(
      /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\/\*[\s\S]*?\*\//g,
      (match, string?: string) => string ?? " ",
    );
  }
  let out = "";
  let at = 0;
  for (const token of lexJs(text)) {
    if (token.kind !== "comment") continue;
    out += text.slice(at, token.start) + " ";
    at = token.end;
  }
  return out + text.slice(at);
}

// Vite's CSS handling claims any id with `.css` before its end or a `?`, and empties it in the
// tests. So a built file's id ends in `.built` instead.
const BUILT = "\0built:";

const built = {
  name: "built",
  enforce: "pre" as const,
  resolveId(id: string, importer?: string) {
    if (!id.endsWith("?built") || !importer) return null;
    return BUILT + resolve(dirname(importer), id.slice(0, -"?built".length)) + ".built";
  },
  async load(id: string) {
    if (!id.startsWith(BUILT)) return null;
    const file = id.slice(BUILT.length, -".built".length);
    if (file.endsWith(".md"))
      return `export default ${JSON.stringify(readFileSync(file, "utf8"))};`;
    const { code, errors } = await format(file, stripComments(file, readFileSync(file, "utf8")));
    if (errors.length) throw new Error(`${file}: ${JSON.stringify(errors)}`);
    return `export default ${JSON.stringify(code)};`;
  },
};

export default defineConfig({
  // craftz() sets the format and lint rules, and the site: `vp build` hands the folder
  // `prose build` writes to Cloudflare, assets only.
  plugins: [built],

  // Oxfmt and Oxlint leave the fixtures as they're written.
  fmt: { ignorePatterns: ["tests/fixtures/**"], proseWrap: "never" },
  lint: {
    ignorePatterns: ["tests/fixtures/**"],
    plugins: ["typescript", "unicorn", "import"],
    categories: { correctness: "error" },
    options: { typeAware: true, typeCheck: true },
    // Beyond correctness, rules that caught real code in a trial across craftz, prose, markz and a
    // private application: dead conditions and casts, leftover empty imports, and promises
    // nobody awaits.
    // The rules after `restrict-template-expressions` went on once no file broke them: a thrown
    // string, an unbound method, a `+` on an object, or an `any` returned or passed on.
    // The promise rules read `.ts` files, since type-aware rules don't run in a `.svelte` script.
    rules: {
      "no-empty": "error",
      "no-case-declarations": "error",
      "import/no-empty-named-blocks": "error",
      "typescript/no-unnecessary-type-assertion": "error",
      "typescript/no-unnecessary-condition": "error",
      "typescript/no-floating-promises": "error",
      "typescript/no-misused-promises": "error",
      "typescript/await-thenable": "error",
      "typescript/no-base-to-string": "error",
      "typescript/no-deprecated": "error",
      "typescript/require-array-sort-compare": "error",
      "typescript/restrict-template-expressions": "error",
      "typescript/no-unsafe-enum-comparison": "error",
      "typescript/only-throw-error": "error",
      "typescript/no-redundant-type-constituents": "error",
      "typescript/restrict-plus-operands": "error",
      "typescript/unbound-method": "error",
      "typescript/prefer-promise-reject-errors": "error",
      "typescript/no-unsafe-function-type": "error",
      "typescript/no-misused-spread": "error",
      "typescript/no-explicit-any": "error",
      "typescript/no-unsafe-return": "error",
      "typescript/no-unsafe-argument": "error",
      "typescript/use-unknown-in-catch-callback-variable": "error",
      "typescript/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: true },
      ],
      "typescript/no-unsafe-assignment": "error",
      "typescript/no-unsafe-member-access": "error",
      "typescript/no-unsafe-call": "error",
      "typescript/no-unnecessary-type-parameters": "error",
      // prose's own. A cast claims a type nobody checked, so a value is narrowed where it's read.
      "typescript/no-unsafe-type-assertion": "error",
    },
  },

  /** @prose
   * # The build
   *
   * Builds the library and the command for Node, where the parser and the renderer run.
   * `src/index.ts` and `src/cli.ts` become `dist/*.js`, with their types.
   *
   * The bundler inlines every package outside `dependencies`. So markz is a dev dependency, and
   * its code ships inside `dist/`. So the package has no dependencies at all. `onlyBundle` names
   * markz as the one package allowed in, so a new import that slips into the bundle is reported.
   *
   * What ships is readable code, without its prose, as the page's files are. A `/*!` banner
   * carries the license, so it stays with the code even when another build bundles prose. It isn't minified, so
   * anyone reading it in `node_modules` can follow it. Comments are stripped, but license comments
   * stay, and so do annotations like `@__PURE__`, which help a bundler that takes prose in.
   * There are no sourcemaps. They would carry every source file whole, and the source is on GitHub.
   * The one doc that ships is [usage](docs/usage.md), inside `dist/cli.js`, for `prose rules`.
   */
  pack: {
    entry: ["src/index.ts", "src/cli.ts"],
    format: "esm",
    platform: "node",
    deps: { onlyBundle: ["@amitkaps/markz"] },
    // `type: "module"` already makes `.js` ESM; tsdown's Node default would emit `.mjs`.
    fixedExtension: false,
    dts: { generator: "oxc" },
    sourcemap: false,
    banner: { js: "/*! @amitkaps/prose · MIT License · https://github.com/amitkaps/prose */" },
    outputOptions: { comments: { legal: true, annotation: true, jsdoc: false } },
    // publint checks the package's `exports`, `files` and types, and fails the build on a problem.
    publint: { strict: true },
    plugins: [built],
  },

  test: {
    expect: { requireAssertions: true },
    environment: "node",
    include: ["tests/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/.git/**", ".claude/worktrees/**"],
  },

  /** @prose
   * # Verify
   *
   * `verify` runs `all`, whose tasks run side by side, as
   * [craftz's rules](https://craftz.amitkaps.com/docs/rules.md#scripts-verify) say. This
   * repository reads itself with the command `build` writes, so `docs`, its prose check, and
   * `site`, its prose build, wait for `build`. They're tasks, not scripts, so each can.
   */
  run: {
    cache: { scripts: false, tasks: true },
    tasks: {
      docs: { command: "pnpm prose check", dependsOn: ["built"] },
      site: { command: "pnpm prose build", dependsOn: ["built"] },
      all: {
        command: "true",
        dependsOn: ["checked", "tested", "built", "docs", "site"],
        cache: false,
      },
      tested: { command: "pnpm run test", cache: { input: [{ auto: true }, "!dist/**"] } },
      built: { command: "pnpm run build" },
      checked: {
        command: "pnpm run check",
        cache: { input: [{ auto: true }, "!dist/**"], env: ["CRAFTZ_PACKED"] },
      },
    },
  },
});
