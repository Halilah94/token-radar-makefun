# Token Radar — radar-2

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Halilah94/token-radar-makefun/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Halilah94/token-radar-makefun/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for the make.fun bounty **token-radar-01**.
It reads a sealed DefiLlama snapshot of 758 protocols, ranks the ones that
record no token by what their launch would be worth, and hands in a static
dashboard a reader can use to pick what to farm next.

## What it does

- **Board:** 226 ranked rows — all 40 protocols on the snapshot's watchlist
  (TVL ≥ $50M, no token recorded, not a wrapped/staked/bridged product)
  plus the 186 pre-token protocols below the floor. Live-token protocols
  are kept apart in their own view at the market's own market cap, never
  mixed into the ranking.
- **Value model (radar-2, no names hardcoded, no look-ahead):**
  `implied = TVL × category multiple × growth × maturity × chain breadth`
  - *Category multiple:* the shrunk median market-cap/TVL of live-token
    protocols in the same category, read from this same snapshot
    (5 pseudo-counts toward the global median, clamped 0.05–0.80×).
  - *Growth:* `1 + clamp(7d TVL change, −50%, +100%) × 0.6`.
  - *Maturity:* rises with days listed (unknown age = 365 days).
  - *Chain breadth:* +5% per extra chain, capped at 1.20×.
  - The dashboard recomputes every row from the snapshot figures and
    checks it against `board.json` (`impliedOf` in `dashboard/app.js`).
- **Farm plans:** every row carries a 7-step plan derived from its own
  record (category, chains, TVL, age), each step with a cost and a time.
- **Dashboard:** dark radar theme, sortable and filterable board
  (search, category, chain, 7d growth, watchlist-only), a detail view
  per protocol with the full model breakdown, and a live-token view.
  No network: the page runs entirely from `data.js`.

## Run it locally

Requires Node.js 22.18+ (tested on Node 24) and the kit's snapshot:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-kit>/input/snapshot.json
```

This writes `out/board.json`, `out/data.js`, `out/dashboard/`,
`out/screenshots/` and `out/dossier.json`. Open
`out/dashboard/index.html` in a browser (it reads `../data.js`).

To re-take the three screenshots (board, detail, filtered view) with
headless Chromium via Playwright, see the commands in the build notes
in this repo's history — screenshots are committed under `screenshots/`
as `1-board.jpg`, `2-detail.jpg`, `3-filtered.jpg`.

## Layout

- `main.ts` — entrypoint: reads the snapshot, writes the board,
  `data.js`, dashboard, screenshots and `dossier.json`.
- `lib/model.ts` — the radar-2 model, farm plans and board validation.
- `vendor/makefun-board.ts` — make.fun's dossier library (kit-supplied).
- `dashboard/` — `index.html`, `app.css`, `app.js` (no network, no framework).
- `screenshots/` — the three graded screenshots, rendered from this dashboard.

---

<sub>Entered on [make.fun](https://make.fun/?ref=490bjtds&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

## Honesty notes

- "Records no token" means DefiLlama's record carries no token — not proof
  a protocol has none.
- Implied values are this entry's own claims from the snapshot's figures
  only. Nothing here predicts whether or when a token will be issued.
