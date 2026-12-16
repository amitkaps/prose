#!/usr/bin/env node
/** @prose
 * # The `prose` binary
 *
 * Runs the command its arguments name ([commands.ts](commands.ts)), and prints a failure as one
 * `prose: error:` line. It's apart from the commands so a test can read them without running one.
 */
import { finding } from "@amitkaps/markz/rules";
import { main } from "./commands.js";

// A reader that stops early, like `| head`, closes the pipe. That's done, not a crash. `check`
// writes its warnings to stderr, so that pipe closes too.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") process.exit(process.exitCode ?? 0);
    throw error;
  });
}

main(process.argv.slice(2)).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${finding({ tool: "prose", level: "error", message })}\n`);
  process.exit(1);
});
