# SPEC — Token Launch Radar (make.fun bounty "token-radar-01")

You are the coding agent building this entry on the owner's Windows laptop.
Work through this file top to bottom, in order. Commit after each numbered
build step. Everything you write must be your own code written in this
session — the bounty has a transcript gate that credits only code the
recorded agent sessions wrote, and an entry whose files match another
entry's files is refused. Use the kit's starter only as a reference for the
required shapes (file layout, output format, gate limits). Do not copy its
model or dashboard code verbatim: rewrite them in your own design.

## The competition (facts)

- Bounty: "Build the best token launch radar", slug `token-radar-01`,
  harness program/v1, sponsor make.fun. Prize pool $1,325 (1st $1,000;
  2nd–5th $50; 6th–10th $25). Deadline **2026-12-14 10:00 UTC**. Entry is
  free. An AI judge compares dashboards two at a time from their dossiers
  (3 screenshots + dashboard source text, capped at 65,536 bytes).
- Judge criteria, most important first:
  1. A working radar: covers **every** protocol on the snapshot's
     watchlist, ranks pre-token protocols by a stated implied value, and
     the screenshots and the code agree (a screen with no data or code
     behind it counts for nothing). The watchlist is the floor, not the
     ceiling: rows below it are welcome.
  2. The value model: implied value derived from the snapshot's own
     figures — TVL, 7-day TVL change, and how long the protocol has run
     with no token — never from a hardcoded list of names. Token-bearing
     protocols are separated from pre-token ones.
  3. Farm plans: concrete steps per protocol, with what they cost and how
     long they take. No slogans.
  4. The dashboard as a page: sortable and filterable, readable at a
     glance, a detail view for every protocol.
  5. It looks made: a chosen palette, consistent spacing, readable type.

## Inputs on this laptop

- Kit folder: `%USERPROFILE%\token-radar-kit\token-radar-01-kit\`
  - `input\snapshot.json` — the sealed DefiLlama snapshot (758 protocols,
    40 on the watchlist; fields per `input\README.md` — read it).
  - `starter\` — the house's working reference entry (layout + shapes).
  - `vendor\makefun-board.ts` lives inside `starter\vendor\`.
  - `RULES.txt` — the full rules; consult it if anything here is unclear.
- This repository folder is your working directory. Node.js 22 is
  installed; run TypeScript directly with `node` (type stripping).
  Standard library only — no npm installs, no network calls at runtime.

## Gate limits (the scorer refuses anything outside these)

- `board.json`: 100–4000 rows; every watchlist slug covered.
- Each row's farm plan: 3–12 steps, each step a string of 20–600 chars.
- Implied value per row: a positive number, at most 100000000000000.
- `screenshots/`: 3 or 4 images, each ≤ 512 KiB, long side ≤ 1440 px,
  short side ≥ 800 px, names of letters/digits/`._-` only.
- `dashboard/`: ≤ 400 files, ≤ 4 MiB total, renders with **no network**
  (no external fonts, scripts, images or links — everything local).
- Dossier text ≤ 65,536 bytes; dossier file ≤ 1.5 MiB.
- `vendor/makefun-board.ts` must stay **byte-identical** to the kit's
  copy — never edit it.
- LICENSE: MIT (the starter's LICENSE file, kept as-is).

## Setup (do this first, in this session)

1. Copy from `starter\` into this repo root: `main.ts`, `lib\model.ts`,
   `vendor\makefun-board.ts`, `dashboard\` (3 files), `screenshots\`
   (3 files), `LICENSE`. These are the base you will now rewrite.
2. Create `.makefun\owner.json` containing exactly:
   `{"wallet": "2xPKE8BzR3DhRavwNhTKjvc5pziScgs44noFb7hXarbr"}`
   (This is the entrant's public payout wallet address — it proves the
   repo belongs to the make.fun account. It is not a secret.)
3. Also copy the kit's `input\snapshot.json` to `input\snapshot.json`
   in this repo, for local runs.
4. `git init` (if needed), `git add -A`, and commit:
   `chore: starter base, claim file, sealed snapshot`
5. Tell the owner: "Setup committed" and continue without waiting.

## Build step 1 — rewrite `lib/model.ts` (your own valuation model)

Design and write an original model. Required behaviour:

- Parse and validate the snapshot (same input contract as the starter).
- Split protocols into: token-bearing (already trades — excluded from the
  board but counted and reported as "already launched"), and pre-token.
- Peer multiples from the snapshot itself: for each category, compute the
  median market-cap/TVL ratio of the token-bearing protocols in that
  category (fall back to the global median when a category has fewer
  than 3 token-bearing peers). A pre-token protocol's base implied FDV =
  its TVL × its category's median multiple.
- Adjust the base with factors computed only from snapshot fields, each
  documented in a code comment and in the dashboard's methodology text:
  - momentum: 7-day TVL change (clamp its effect, e.g. ±35%);
  - maturity: days since `listed_at` with no token (longer = more
    overdue a launch, within a sane cap);
  - breadth: number of chains (small bonus, capped).
- Produce per row: rank, slug, name, category, chains, tvl_usd,
  change_7d, implied_value_usd, a confidence label (high/medium/low from
  data completeness and peer count), a one-line thesis, and a farm plan.
- Coverage: all 40 watchlist protocols, plus the highest-TVL pre-token
  protocols below the floor until the board holds 220–260 rows.
- Farm plans: generate 4–6 steps per protocol from its category, using
  templates you write per category family (Dexs, Lending, Bridge,
  Yield, Derivatives, Other fallback). Every step must name a concrete
  action, an estimated cost in USD, and a time commitment (use the
  protocol's real name and chains in the text; vary wording by row data
  such as TVL tier and chain count, so plans are not identical clones).
- Export the same functions the starter's `main.ts` expects
  (`parseSnapshot`, `buildRadar`, `boardIssue`, `dataScript`) with the
  same output shapes, extended where the dashboard needs more.
- Commit: `feat: original valuation model and farm-plan generator`

## Build step 2 — rewrite the dashboard (your own design)

Rewrite all three files (`dashboard/index.html`, `dashboard/app.css`,
`dashboard/app.js`) from scratch in your own design. Requirements:

- Data comes only from the `data.js` file that `main.ts` writes next to
  the page (the starter's mechanism). No fetch, no external assets.
- Views: (a) the board — a sortable table (rank, protocol, category,
  chains, TVL, 7d change, implied value, confidence) with every row;
  (b) a detail view for each protocol (click a row): all its figures,
  its thesis, its full farm plan with costs and times, and where it sits
  vs its category peers; (c) filters: text search, category filter,
  chain filter, minimum TVL, watchlist-only toggle — combinable.
- A header strip with live summary stats computed from the data:
  protocols scanned, pre-token found, watchlist coverage (must read
  40/40), aggregate implied value, top pick.
- A visible "How the value is computed" methodology section on the page,
  stating the model in plain words (peer multiples from this snapshot,
  momentum, maturity, breadth) — the judge reads the page source.
- Design: one coherent dark theme of your choosing, consistent spacing,
  tabular numerals, readable at a glance in a 1440×900 screenshot.
- Commit: `feat: original radar dashboard (board, detail, filters)`

## Build step 3 — `main.ts` and local run

- Adjust `main.ts` only as needed for your model/dashboard (keep its
  contract: reads `--input`, writes `board.json`, `data.js`, copies
  `dashboard/` and `screenshots/`, writes `dossier.json` last via
  `buildDossier` from the untouched vendor file).
- Run it:
  `node main.ts --input input\snapshot.json` with environment
  `MAKEFUN_OUTPUT_DIR=out` (PowerShell: `$env:MAKEFUN_OUTPUT_DIR="out"`).
- Verify the console summary: rows ≥ 100, watchlist 40/40 covered, no
  gate issue printed. Open `out\dashboard\index.html` in the browser and
  check the board, one detail view, and one filtered view render with
  real data.
- Fix what is broken; at least one source file should end up edited in
  two separate passes during this build (the gate expects real work).
- Commit: `chore: verified local run, board and dossier generated`

## Build step 4 — screenshots (owner does this with your guidance)

- Tell the owner exactly this: open `out\dashboard\index.html`, set the
  browser window to about 1440×900, and save three PNG screenshots into
  this repo's `screenshots\` folder, replacing the starter's files:
  `1-board.png` (the board), `2-detail.png` (one protocol's detail
  view), `3-filtered.png` (a filtered view, e.g. one category +
  watchlist-only). Each file must be under 512 KiB.
- After the owner confirms the screenshots are saved, re-run the
  `main.ts` command from step 3 so the dossier includes them, then
  commit: `feat: entry screenshots from the built dashboard`

## Build step 5 — finish

- Final commit if anything is uncommitted, then `git push` to the
  `main` branch of the GitHub remote (`origin`).
- Print a summary for the owner: repo URL, final commit SHA (full 40
  characters), board row count, watchlist coverage, and the three
  screenshot file sizes. Stop there — submission happens elsewhere.

## Hard rules

- Never edit `vendor\makefun-board.ts`.
- Never put any API key, password, private key or personal data in the
  repo or in your messages. The only wallet string allowed is the public
  payout address in `.makefun\owner.json` above.
- No network access from the dashboard or from `main.ts` at runtime.
- If a step fails twice, stop, explain the error plainly, and wait for
  the owner instead of improvising around it.
