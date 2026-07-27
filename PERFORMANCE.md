# Initial-load performance

The performance suite measures the public `/` route from navigation through the
first complete canvas frame and the end of its one-second fade. Browser load
timings, renderer stages, long tasks, and resource sizes are retained for
diagnosis; the mobile first-frame and fully-visible medians are the blocking
metrics.

## Local commands

`pnpm perf:load` builds the production app, starts it on a free local port,
installs the pinned Chrome for Testing build when needed, verifies the browser
contracts, and writes JSON plus Markdown to `.perf/local/`.

Use `pnpm perf:load -- --quick` for two mobile samples and one desktop sample.
`pnpm perf:aa -- --quick` interleaves the same build as both base and head to
validate the comparison path. `PERF_CHROME_PATH` can override the pinned browser
for troubleshooting, but CI always uses Chrome `151.0.7922.47`.

Run comparator unit tests with `pnpm test:perf`. Compare previously captured
files with:

```sh
pnpm perf:compare -- --base base.json --head head.json --anchor anchor.json
```

## Regression policy

Pull requests benchmark the exact base and head commits in isolated worktrees
and alternate their samples through one browser process. A mobile metric fails
when it is both more than 15% and more than 150 ms slower than the PR base. It
also fails when it is both more than 25% and more than 300 ms slower than the
historical anchor. Missing milestones, browser errors, failed requests, or an
incomplete sample set are hard failures.

During the suite's first rollout only, a base commit with no ThoughtCast timing
marks may use the former `canvas.opacity-100` readiness signal plus the measured
fade duration. Any base with even a partial timing contract is held to the full
contract, so broken instrumentation cannot silently fall back.
If the first rollout's base has no usable scene at all, CI records that base as
unavailable and performs strict head-contract validation without a paired gate.
This bootstrap path is no longer used once a benchmarked commit reaches `main`.

The mobile profile is 390×844 at DPR 3 with Puppeteer's Fast 4G network profile
and 4× CPU throttling. Seven samples are aggregated. The unthrottled 1440×900,
DPR 2 desktop profile records five samples and is report-only. All measured
navigations use fresh browser contexts, empty storage, and disabled caches.

## Git-note history

Successful `main` runs store raw structured results under
`refs/notes/performance`. `refs/notes/performance-anchor` identifies the single
anchor commit. `pnpm perf:history -- --limit 20` fetches these refs and prints a
first-parent trend; add `--json output.json` to export it.

The first successful run creates the anchor. A changed benchmark profile creates
a new compatible anchor automatically. An intentional performance-budget reset
must be run manually from the **Initial-load performance** workflow with
`reset_anchor` enabled and a non-empty reason.

After the workflow has produced a stable run, require the
`initial-load-performance` check in the repository's branch-protection rules.
