# Development

How to work on prose itself. That's how to build it, test it, release it and deploy its site. What every repository shares, like the toolchain, CI, the Worker's settings and releases, is in [craftz's rules](https://craftz.amitkaps.com/docs/rules.md), and isn't repeated here. The rules for changing it are in [AGENTS.md](../AGENTS.md).

## Build and test

```sh
pnpm install
pnpm run check         # format, lint and types
pnpm run test
pnpm run build         # the library and the command (vp pack)
pnpm run prose         # read this repository with the command build wrote
pnpm run test:browser      # the accessibility audit and the keyboard check, in Chromium
```

The build and server tests run against the committed [`tests/fixtures/simple`](../tests/fixtures/simple/), because `prose build` reads `HEAD`. Commit a change to the fixture before testing it.

## What ships

The package is one bundle with no dependencies, about 250 KB unpacked. It's readable code without its prose, the same choice the page's own files follow.

- **Bundled.** markz is inside `dist/`, so installing prose fetches one package. A fix in markz reaches prose's users with prose's next release.
- **Not minified.** A bundler that takes prose in minifies it for its own app, and anyone reading `node_modules` can follow the code.
- **No comments, but a license.** The build strips comments from the code, but keeps license comments and annotations like `@__PURE__` ([vite.config.ts](../vite.config.ts)). A `/*!` banner names the license, so it stays with the code if another build bundles prose.
- **Types with their documentation.** `dist/index.d.ts` keeps the comment above each export, `@prose` included, so an editor shows it on hover. Nothing strips it. Each export's comment is written for that use ([writing](writing.md#in-each-language)).
- **No sourcemaps.** They would carry every source file whole, prose included, at twice the size of the code. The source is on GitHub.

`vp pack` runs [publint](https://publint.dev) on the package, and fails the build on a problem. It checks `exports`, `files` and the types. arethetypeswrong was ruled out, because it tests old Node resolution that an ESM package for Node 26 doesn't support.

## Browser checks

`pnpm run test:browser` runs the accessibility audit and the keyboard check in Chromium, and the `browser` workflow runs it when `package.json` changes, as a release does. The audit runs axe on every page of this site, in both colour schemes, at a desktop and a phone width ([tests/axe.ts](../tests/axe.ts)). The keyboard check reads a page of each kind with Tab, Enter, Space and Esc ([tests/keyboard.ts](../tests/keyboard.ts)). To run one alone, build, then `node tests/axe.ts` or `node tests/keyboard.ts`. Together they take about two minutes, which is why they aren't in `verify`, and `pnpm pr` doesn't run them.

After `pnpm install`, run `pnpm exec playwright install --only-shell chromium` once, and again when Playwright's version changes. A Claude Code session does it at its start, through the shared session-start hook, and the cloud image ships the headless shell for the version [craftz pins](https://craftz.amitkaps.com/docs/rules.md#tools-playwright), so it downloads nothing there. To look at a page you changed, save it as a PNG with `pnpm craftz shot <url> <file.png>`. The checks use Playwright's own Chromium, not the Chrome on the machine, so a laptop, a cloud session and CI run the same browser.

The review that added the checks ruled out three things:

- A reason a reader can hear on the disabled switch. A disabled button is out of the tab order, and saying why would be noise on every doc.
- Labels for a task list's checkboxes. markz writes them as GFM does, and the audit accepts it ([tests/axe.ts](../tests/axe.ts)).
- Keyboard shortcuts, since single keys clash with a screen reader's. And the ARIA tree pattern, since the rail is navigation, a list of links.

## Release

prose releases the way every package does, as [craftz's rules](https://craftz.amitkaps.com/docs/rules.md#releases) set out. These steps run from this folder, in order.

1. Update the summary of [plan.md](plan.md) to name the new version, with no step ticked, and merge it. `craftz release` stops otherwise. Below 1.0, a `breaking` change since the last release takes the next minor version.
2. Run `pnpm craftz release X.Y.Z --notes "…"`, with what to change when upgrading as the notes. They go above the list of pull requests, which GitHub writes from their labels ([notes.yml](../.github/notes.yml)).
3. The pull request it opens merges once CI passes, and that is the release. The `release` workflow then stages the version on npm, tags the commit and publishes the GitHub release.
4. Wait for the `browser` workflow, which the merge starts and which takes about two minutes. `pnpm gone` says how it ended. If it failed, don't approve the version. Fix the cause and release the next one.
5. Approve the staged version on npmjs.com with 2FA. Nobody can install it until then.

The browser checks run on the merge, not on the pull request, so nothing but step 4 holds a version that fails them. To know sooner, run `pnpm run test:browser` before step 2.

The site needs no step of its own, because Cloudflare builds it from `main` ([the site](#the-site)). Each tool that runs prose takes the new version through craftz's next release.

## The site

[prose.amitkaps.com](https://prose.amitkaps.com) is this repository read with prose, on a Cloudflare Worker with static assets. It builds from `main`, so its configuration is a file in the repository, [cloudflare.config.ts](../cloudflare.config.ts). Every merge deploys it.

The `prose` Worker has the build settings every Worker has, in [craftz's rules](https://craftz.amitkaps.com/docs/rules.md#cloudflare). `verify` reads the repository into `.prose`, once `build` has written the command it reads with, as [craftz's rules](https://craftz.amitkaps.com/docs/rules.md#a-static-site) has it. `ship` uploads that folder, through `craftz deploy`.

`cloudflare.config.ts` names the domain, `prose.amitkaps.com`, which needs the `amitkaps.com` zone on the same Cloudflare account. It also sets up the two things [usage](usage.md#build) asks of a host. It serves `404.html` for a missing address, and serves `/src/store.ts` from `src/store.ts.html`.
