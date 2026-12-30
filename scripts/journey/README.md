# Fairtrade journey harness (Playwright)

The canonical, app-agnostic layer for the Playwright **journey** harness, plus
fairtrade's own element journeys. A journey is a scripted, agent-runnable
feature flow that produces motion evidence and machine-readable validation; it
is the interaction arm alongside the screenshot harness in `scripts/`.

`lib/` owns the **shared workspace source** pieces, never published runtime code.
Consumers (peasant, village) vendor `lib/` into their own journey harness and
own everything app-specific: the Playwright config, the authenticated/theme-pinned
fixtures, and the journeys themselves. This is the same vendoring model as
`scripts/surface-gate.mjs`. Fairtrade's own element journeys (Storybook-driven
component interactions, the built-app checks) live next to `lib/` and run in CI
through the official Playwright container, so no system Chrome and no
sandbox-helper dance.

Playwright is the required repeatable runner and the sole required full-catalog
path. Puppeteer stays focused compatibility and local evidence only, never an
unfiltered full catalog. An optional local attach target (agent-browser, when
installed) is local exploration only, never a dependency, install step, CI
dependency, or CI oracle.

## Local bridge and process command

Fairtest carries two bridge commands, with different mounts:

- **`fairtest dev` is optional and local-only.** A maintainer runs
  `pnpm fairtest dev -- --target=product` to start the exact adapter-selected
  app on loopback and read back the URL, scenario, route, fixture, action, and
  provenance. It is interactive exploration, never a required CI step, oracle,
  or evidence path, and it can be removed without changing the required mounted
  proof.
- **`pnpm test:fairtest:process` is the sole process-only required-CI command.**
  It runs the four real OS process cases and writes `guards/process-cleanup.json`
  after the selection receipt and before the mounted producer. It refuses any
  invocation without `FAIRTEST_CI_PROCESS=1` and a protected `FAIRTEST_RUN_ROOT`.

The local bridge prints an attach instruction only when `--attach` is passed. It
names an already-installed agent-browser for local exploration and never
imports, installs, or invokes that tool; the bridge is fully useful without it,
and no required workflow carries the dev command or its attach hint.

## What `lib/` provides

| File | Role |
|---|---|
| `lib/determinism-constants.mjs` | The pinned epoch and PRNG seed |
| `lib/determinism.mjs` | Frozen clock + seeded PRNG, installed via `context.addInitScript` |
| `lib/assertions.mjs` | axe scan, computed design-token checks, theme assertion |
| `lib/fixtures.mjs` | Theme-pinned context with determinism (fairtrade's own fixture) |

## Element journeys

| File | Replaces | Covers |
|---|---|---|
| `storybook-smoke.journey.mjs` | `scripts/sbsmoke.mjs` | Every story renders, play() runs, no JS errors |
| `app-validate.journey.mjs` | `scripts/validate.mjs` | The twenty built-app interaction checks, plus the reduced-transparency check |
| `session-group-disclosure.journey.mjs` | — | The shared disclosure: expand, count, tokens, axe |
| `transcript-columns.journey.mjs` | — | The transcript's scrolling columns (the trace stream, the filters rail) at 1440 and 390 in both themes: scrollWidth equals clientWidth, so a closed definition bubble never widens them; a named CSS mutation proves it fails for that reason |
| `transcript-overview-placement.journey.mjs` | — | Where the session overview is mounted, both themes: at 390 it is a card, the first item of the transcript scroller, the chrome above the stream is the header alone and a scroll takes the card out of view; at 1400 nothing of it stands above the conversation and it is the first of the graphs; the card starts closed and stays as the reader leaves it; the partial-read line is checked at both widths; the turn being read is held while the card folds, the search opens, the rest of a session is loaded, and the reader leaves the full trace and comes back, with and without notes beside the turns (`overview-hold.mjs`, scroll anchoring off). Named CSS and attribute mutations prove the placement checks fail for each reason; `pnpm test:transcript-overview-hold:mutations` rebuilds the demo per source mutation of the hold and proves the hold cases fail |
| `touch-targets.journey.mjs` | — | On a touch screen (pointer: coarse) at 390 in both themes, every control reaches 44px: session tabs, crumb links, page buttons, section toggles, sort headers and small buttons grow, a switch keeps its 28px track and takes a 44px reach, and a mouse keeps the desktop size; four named CSS mutations prove it fails for each reason |
| `turn-header.journey.mjs` | — | On touch phones 390, 360 and 320 wide, a turn's header keeps one line past turn 100 with an age like `10h ago`, notes and a host's own button in it; the copy link and the notes button reach 44px, no two buttons overlap, and every name stays; three named CSS mutations prove it fails for each reason |
| `transcript-trail.journey.mjs` | — | At 1440, 1280 and a 390 touch screen in both themes a host's transcript trail keeps the trail's rule (`scripts/transcript-trail-rule.mjs`): one line, every crumb whole while it fits, the current crumb gives way first down to its floor, every cut ends in an ellipsis, nothing below its floor or cut with room to spare; each case names exactly the crumbs that shorten (a collective trail, a full row, a long repository name, a pull request trail, a long collective name). Named CSS mutations (a crumb at 0 width, a clip without an ellipsis, a crumb cut with room to spare, a crumb shortening before the current crumb) prove it fails for each reason |
| `consent-summary.journey.mjs` | — | Every use of the consent summary in both themes: under 480px each text takes the full row under its label, from 480px label and text stand side by side with one shared edge. The dialog's buttons leave room around their words on one line or two. Named CSS mutations prove each check can fail |
| `card-insets.journey.mjs` | — | Card insets on the demo's settings screens, desktop and phone: every setting row's and group summary's content starts and ends the same distance from its edges, at least the `--card-pad` floor, nothing crosses its content box, the label, help and a stacked value share one left edge, and dividers span the card; seven named CSS mutations prove it fails for the intended reason |
| `disabled-buttons.journey.mjs` | — | Disabled buttons on the demo's controls and states sections, the publish dialog (after a failed scan, while publishing), the consent dialog (before consent; busy and before leaving, from Storybook) and the tour's first step, plus the other disabled controls (a radio's and the switches' labels, a menu row and a palette row), with the theme bound by fixture row: each draws unfaded (opacity 1, no filter or blend mode), takes no pointer events (a label row may keep them for its not-allowed cursor), paints its variant's fill and `--rule-strong` edge (a ghost stays edgeless) and never an amber fill, paints its label and unfaded glyphs in `--ink-disabled` at 4.5:1 and its edge at 3:1, keeps a busy ring at 3:1, and, when the row names its enabled twin, keeps that twin's box and differs from it; the served assets must be the bytes in `dist/` (or `storybook-static/`). Twenty-one named CSS mutations, the opacity-only rules and the `--ink-4` label it replaced among them, prove it fails for each reason |
| `focus-specimen.journey.mjs` | — | The controls specimen's focus examples on the built demo, with the theme bound by fixture row: the forced button and input (`[data-focus-visible]`) paint the outline, edge, label, fill and shadow their twin paints with real keyboard focus, and the twin draws a ring, also when a browser reset follows in the same cascade layer; every forced example on the page has a row and is not a Tab stop; named mutations (CSS, and attribute changes that restore a Tab stop or add a forced example without a row), the colours the specimen used to fake among them, prove it fails for each reason |
| `library-pickers.journey.mjs` | — | The pickers above the transcript library table in both themes: an open panel stays inside a desktop, a short and a phone window, opens on the side with more room, and scrolls to its last choice, ending halfway through a row while there is more; an empty mark is empty with an edge that can be seen. Named CSS mutations prove both checks can fail |
| `one-line-rows.journey.mjs` | — | The transcript list with one line per row and the view menu beside it, at 1440, 1024, 390 and 320 in both themes: a wide row keeps every figure and its state on the title's line, a narrow table puts them under the title with their words and never scrolls sideways, and the menu stays inside the window, applies a choice at once, stays open and gives focus back on Escape. Named CSS mutations prove each check can fail |
| `discover-list.journey.mjs` | — | The public transcript list at 1440, 1024, 390 and 320 in both themes: the search field and the filters button share a line, a long handle or project name breaks inside its row, a narrow list puts who, project and date under the title, and the filters panel opens inside the window. Named CSS mutations prove the checks can fail |
| `helper-thread-rows.journey.mjs` | — | Helper-thread rows in a table with a title of 300 letters and an opened helper thread, at the widths beside a sidebar at 1024 and 768 and on a phone, in both themes: a title takes two lines at most, the table keeps to its box, a table that has to scroll never widens the page, and a comma follows its fact without a space. |
| `app-sidebar.journey.mjs` | — | The search key hint, shown with a mouse and hidden on a touch screen. AppSidebar motion: the current-item indicator rests on the current item (desktop, phone drawer), the drawer opens and closes, reduced motion moves nothing, axe finds every part of it in a landmark, and at 1440 and 390 the notice slot reads the same `--asb-page-pad` as the page beside it, which keeps its inline padding |

The smoke journey is the sole required full-catalog path: every story renders,
play() runs, no JS errors. It also absorbs `scripts/check-map-pointer.mjs`:
Playwright clicks are trusted input events, which is what that script proved
separately with a raw CDP mouse. The retired scripts stay for local use. The
timeline probes (`test:timeline-rendered`,
`test:timeline-session-route:mutations`) are focused compatibility checks that
still drive puppeteer-core; in the container they read Playwright's bundled
Chromium from `CHROME_PATH` and launch unsandboxed when root, matching
Playwright's own default. Do not run an unfiltered Puppeteer full catalog.

## Served-build check

A journey that checks which build it measures calls `assertServedBuild(page)`
from `served-build.mjs`. It fetches every stylesheet and entry module the page
links from its own `/assets/` and requires the bytes in `dist/` (or
`storybook-static/`, or an absolute build directory a caller names). A chunk loaded with `import()` is pinned by the entry
module that names it by content hash, so it is not compared itself. The
`markers` option names text the build under test must carry, so a build from
before the change fails too; a marker must live in a linked stylesheet or entry
module. The HTML document itself is not compared, so a journey that depends on
its inline script asserts that script's effect (village-observations asserts
`data-theme`). It returns each asset's sha256 for evidence. Not every journey calls it
yet; the callers are listed in `served-build.manifest.yaml`.

Every journey and every mounted probe at the top of `scripts/` (`*.probe.mjs`,
`*-probe.mjs`, `*.browser.mjs`, listed in `requiredProbeCallers`) calls
`assertServedBuild`, with a Playwright or a Puppeteer page. Fairtest keeps its
own record of which assets a page served (the HTML document and every
`/assets/` reference it names, as digests), because its provenance record
defines that set; `scripts/fairtest/fairtest-artifacts.mjs` compares each
digest through `buildMismatch`, the comparison `assertServedBuild` makes for
each asset. So there is one comparison, and breaking it fails the journeys,
the probes and Fairtest together.
`served-build.test.mjs` drives the comparison with the cases in
`scripts/testdata/served-build.yaml`.
It reads the journeys from `scripts/testdata/journey-catalog.json`, which
`catalog-gate.mjs` holds equal to Playwright's list, and fails when a journey in
this folder is missing from it. It holds the callers to the manifest, and fails
a journey line that takes a step the hand copies took: `createHash`, `request.get(`, `fetch(`, a `response`
event listener (`on`, `once`, `waitForEvent`), or `.body()`.
`waitForResponse` stays allowed, so a journey can still wait on an API call.
The same guard holds every mounted probe, and the test requires the Fairtest
module to import and call `buildMismatch`. The guard is a line
scan; the copy lines in the fixture are what it is proven to catch.

## Mutations

A journey proves its gate fails for the intended reason with named fixture
mutations. `assertMutationReported` in `mutations.mjs` is the step they share:
it applies one mutation (a `css` style tag, or an `attribute` set or removed on
every element a selector matches), measures, undoes it, and requires a
failure line that carries the mutation's breach (`ReportMatch`: as its start,
anywhere in it, or as the whole line). With `clean` the page must measure clean
first; `pollMs` keeps measuring a page that can reflect the change late. Each
journey keeps its own fixture, measure function and loop. A mutation that is
neither a stylesheet nor an attribute (transcript-integrity moves a DOM node)
stays in its journey.

Every measure there waits for `settled` in `lib/settled.mjs`: the page shows its
theme and no transition or finite animation is running. Call it with `{ theme }`
after a navigation as well. Do not wait a fixed number of frames instead: reduced
motion shortens a transition to .01ms and does not remove it, so a slow machine
still reads the old colour. `settled.journey.mjs` proves it with slowed transitions.

## Run

```sh
pnpm build-storybook # storybook-static must exist first
pnpm journey         # both themes, artifacts under scripts/journey/.artifacts
pnpm journey:ci      # CI shape: JSON report, no HTML report copy
```

Local failures keep trace and video; CI records them from the first retry.

## Conventions a consumer harness follows

- **Bind theme by row key, not by project name.** Mounted rows use one project
  with one-theme row keys; the row setup pins the app theme control before the
  first navigation and records the observed theme. The existing catalog keeps
  its current projects; do not infer theme from a project name in new rows.
- **Reduced motion at the context level.** Set `use.reducedMotion = 'reduce'` in
  the consumer config; the determinism shim cannot express it.
- **Assert values, not class strings.** Use `expectComputedTokens` and role-based
  locators; a class that stopped resolving to a token is still in the markup.
- **Evidence on every run.** Write the ARIA tree and the axe report to the test's
  output directory (not only attach them), so a passing run is still inspectable
  by an agent.
- **Browser.** Point Playwright at the platform browser (on NixOS, the packaged
  Chrome via `CHROME_PATH`); do not download browsers.

## Vendoring

Copy `lib/*.mjs` into the consumer's journey harness, prepending the vendor
banner. The consumer's `vendor-guard` test fails when the vendored body drifts
from the copy here. When changing a shared file, change it here first, re-vendor,
then update consumers.

A vendored body loads in the consumer's own tree, so `lib/assertions.mjs`
depends on nothing but its own directory plus `@playwright/test` and
`@axe-core/playwright`. It is a byte-vendored shared source, never an app-owned
one: an app that renders one theme as an absent or empty `data-theme` value owns
that normalization in its own target or adapter, and the Fairtrade row theme
contract lives in `scripts/fairtest/fairtrade-targets.mjs`. The
helper-ownership inventory carries a `shared-vendored-source` owner that refuses
any import reaching out of `lib/`, and the compatibility test loads a copy of the
helpers into a tree holding only the shared bodies, so a product semantic cannot
reach a vendored body again. `scanAxe(page, { root })` returns the one compact
report shape declared by `AXE_RESULT_FIELDS`, whether it ran page-wide or scoped.

`scanAxe` takes one second-argument shape: an options object, or nothing. The
positional tag list and positional root selector the old signature accepted are
**refused with a `TypeError`**: destructuring them yields no recognized field, so
the parameter default would scan the whole page with the default tags, which is
a silent wrong answer inside an accessibility gate. A consumer re-vendoring this
body must move its call sites in the same commit, as `scanAxe(page, { tags })`
or `scanAxe(page, { root: "#view" })`; the refusal is the migration signal. The
per-shape inventory in `scripts/journey/lib/journey-compat.testdata.yaml` pins
which shapes are accepted and which must fail before any axe run starts.

Fairtrade's own element journeys (Storybook-driven component interactions) will
live here as well; this slice establishes the shared layer only. The
`fixtures.mjs` theme fixture reads the Playwright project name for the broad
catalog; the retired row-scoped helper must stay deleted, so Fairtest rows
bind their theme through the app-owned target instead. Element
journeys that assume a live clock (story play() functions, the built-app
checks) skip the determinism shim, matching the unshimmed scripts they port.
