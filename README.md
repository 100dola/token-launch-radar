# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/100dola/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/100dola/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An entry for the [make.fun “Build the best token launch radar” bounty](https://make.fun/bounty/token-radar-01).

The radar reads a sealed DefiLlama snapshot of 758 protocols, finds the ones that have real traction but no token yet, estimates what each one's token could be worth at launch, and writes a concrete farm plan for every ranked protocol.

## The model

Every pre-token protocol is valued with a peer multiple derived from the snapshot itself:

- Protocols that already have a token give, per category, a median market-cap / TVL multiple.
- A pre-token protocol's base value is its own TVL times its category's median multiple.
- That base is adjusted by three factors read from the snapshot: 7-day TVL momentum (clamped), maturity (how long the protocol has run without a token), and chain breadth (how many chains it is deployed on).
- Each row also carries a confidence note and a farm plan: numbered steps with estimated costs and durations.

Protocols that already trade a token are scored the same way and set aside as a comparison set. The board covers the full 40-protocol watchlist.

## Run it

Node 22, standard library only:

```
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

This writes `board.json` (the ranked board), `data.js` for the dashboard, a copy of `dashboard/` and `screenshots/`, and `dossier.json` built with the vendored make.fun library.

## Dashboard

`dashboard/` is a static page with no network calls: a sortable, filterable board (search, category, chain, minimum TVL, watchlist-only), a per-protocol detail view with the full valuation breakdown and farm plan, and a methodology section explaining the model.
