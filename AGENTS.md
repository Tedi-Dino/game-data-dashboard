# AGENTS.md

This file is the Codex-facing project guide. It replaces the old Claude Code
entry point for day-to-day AI-assisted development in this repository.

## Project Overview

Personal game data dashboard (`个人游戏数据仪表盘`) for tracking game purchases,
playtime, cost, completion status, achievement completion, dramas, and platform
distribution. It is a single-page Firebase-backed app built with vanilla
JavaScript ES modules.

## Development

This is a zero-build project:

```bash
# Serve the repository root with any static file server
npx serve .
# or
python -m http.server 8080
```

Open `http://localhost:<port>` in a browser. The app loads Firebase ES modules
directly from `https://www.gstatic.com/firebasejs/13.4.0/`; there is no
`package.json`, bundler, install step, or test suite for the frontend.

Firebase Cloud Functions live in `functions/index.js`. The root `index.js` is
only a reference copy; treat `functions/index.js` as authoritative.

Note for Windows PowerShell:
  Use `-Encoding utf8` when reading Chinese files (e.g., `Get-Content -Encoding utf8`).
  Without this flag, Chinese characters may display as garbled text.

Common deploy commands:

```bash
firebase deploy --only hosting,functions         # routine Blaze (paid-tier) release
firebase deploy --only hosting                   # frontend-only release
firebase deploy --only firestore:rules           # security rules (deliberate)
```

> **Caution:** `firebase.json` wires `firestore.rules` into the deploy, so a bare
> `firebase deploy` silently republishes your security rules from this repo. If
> the committed rules are stale or edited, that changes the live permission
> boundary. Prefer `--only hosting,functions` or `--only hosting` for routine
> releases and deploy rules deliberately with `firebase deploy --only firestore:rules`.

> **Blaze plan (`main` / paid-tier):** `firebase.json` includes
> `"functions": { "source": "functions" }` on `main`. The Spark (free-tier)
> configuration lives on the `free-tier` branch (where `functions` is omitted);
> see "Firebase Plan" below and `docs/free-tier-plan.md`.

> **Admin UIDs** live in three places that must stay identical: `firestore.rules`,
> `functions/index.js` (`ADMIN_UIDS`) and `js/config/constants.js` (`ADMIN_UIDS`).
> `tools/tests/config-consistency.test.mjs` enforces this — run it after changing
> an admin.

## Firebase Plan

**Policy (2026-11-22): `main` (Blaze / paid-tier) is now the primary branch and
default plan** (covered by monthly $10 USD credit). The `free-tier` branch
(Spark) is retained as a fallback, so keeping `FEATURES` switches intact ensures
frontend fixes can still be shared cleanly without breaking Spark compatibility.

The `main` branch runs on **Blaze (paid-tier)** with Cloud Functions, Cloud
Scheduler, and Secret Manager enabled. Browser-side paid-tier switches live in
`js/config/constants.js`:

```js
export const FEATURES = {
    STEAM_SYNC: true,        // manual Steam sync via Cloud Function
    SCHEDULED_SYNC: true,    // every-2-days 04:00 Cloud Scheduler run
    APP_CHECK: true,         // reCAPTCHA Enterprise App Check init
};
```

- `SCHEDULED_SYNC` without `STEAM_SYNC` throws at import time — a schedule with
  nothing to run would fail silently.
- `tools/tests/free-tier.test.mjs` asserts that `FEATURES` stays coherent with
  `firebase.json` and `functions/index.js`.
- **App Check is enabled on `main` (Blaze).** `FEATURES.APP_CHECK` is `true`,
  Firestore's App Check enforcement is `ENFORCED`, and
  `functions/index.js` sets `enforceAppCheck: true` and `consumeAppCheckToken: true`
  on `syncSteamData` (`httpsCallable` passes `limitedUseAppCheckTokens: FEATURES.APP_CHECK`;
  `getAI` passes `useLimitedUseAppCheckTokens: FEATURES.APP_CHECK`).
  The reCAPTCHA Enterprise key (`6LfMY1YtAAAAABgEaJfHAA5dnQAX-5lThSZT-Bf3`)
  allows `game-data-dashboard.web.app`, `game-data-dashboard.firebaseapp.com`,
  and `game.netizen-dino.fun`. Note: visitors whose network cannot reach
  `www.google.com/recaptcha` will see a non-blocking warning banner and
  blocked cloud reads/callables; see `docs/free-tier-plan.md` §2.1 for how to
  roll back to `UNENFORCED` / `APP_CHECK: false` on Spark or mainland-only setups.
- **Role-gated UI:** `#steam-sync-btn` is shown only to admins when
  `STEAM_SYNC` is on, and the AI column of the `接下来` modal is shown only to
  admins (Firebase Auth disables new sign-ups so only the admin UID can obtain
  a session), so visitors never see an entry point they cannot call.
- Switching to Spark (`free-tier` branch): omit `"functions"` in
  `firebase.json`, set `{STEAM_SYNC: false, SCHEDULED_SYNC: false, APP_CHECK: false}`,
  and run `node tools/steam_sync/sync.mjs --apply` locally when needed.

**Keep `tools/steam_sync/` working alongside `functions/`.** `functions/` is
authoritative on `main` (Blaze), while `tools/steam_sync/` remains available for
local runs and the `free-tier` fallback; `tools/tests/config-consistency.test.mjs`
asserts admin UID, AI prompt, and Steam ID consistency across them.

## Codex Working Notes

- Prefer small, local edits that follow the existing vanilla JS module style.
- Use `rg` for search and read the relevant modules before changing behavior.
- Do not introduce a build step, framework, package manager, or formatter unless
  the user explicitly asks for it.
- Do not overwrite Firestore data casually. For any bulk data migration, add or
  use a script with a dry-run mode first, then run the write only after the
  target set is clear.
- Keep generated caches and local outputs out of commits, especially
  `__pycache__/`, Firebase debug logs, and tool output directories.
- `AGENTS.md` is the current AI-agent guide. `CLAUDE.md` is legacy context and
  should not be treated as the source of truth.
- `docs/README.md` indexes the documentation. `docs/archive/` holds one-off audit
  reports and finished plans — read them for history, never as current truth.

## Design System

The page uses the **Ant Design 5 Default Light** palette (`#f5f5f5` layout canvas,
`#ffffff` cards with `1px #f0f0f0` borders, `#1677ff` primary accent).
Platform colors follow the AntV / Ant Design 5 BI palette; see
`js/config/constants.js` (`PLATFORM_COLORS`, `ANTD_CHART_COLORS`, `STATUS_META`)
and `design.md`.

Desktop overview (>= 1280px) uses a discrete two-screen paged layout locked to
`100dvh` (animated GPU `transform` + `opacity` slide between Screen 1 and
Screen 2 via header Segmented buttons, right-side `.page-rail`, wheel, or
keyboard `PageUp/PageDown/↑/↓`, with zero vertical overflow down to `1280x720`):
- Screen 1 (`#screen-1`): 3 KPI cards (`消费总览`, `游戏进度与时长`, `剧集与通关率`)
  above `月度消费与时间统计` (7 cols) and `当前动态与状态分布` (5 cols).
- Screen 2 (`#screen-2`): 2×2 grid of `多维结构分布` (doughnut + ranked progress),
  `价格 - 时间性价比分布`, `年度消费与投入时长对比`, and `评分分布与平台性价比`.
Below 1280px, sections stack naturally in a responsive vertical flow.

Chart conventions:

- Trend lines use `pointRadius: 0`.
- The scatter chart uses a subtle `#1677ff` tint gradient, white-bordered points,
  and glow halos for high-rated games.
- Cards and controls follow Ant Design 5 component styling (Statistic, Segmented,
  Switch, Tag, Popover tooltips, and FloatButton speed-dial).

## Architecture

```text
js/
├── config/
│   ├── firebase.js        # Firebase app/auth/firestore/functions init
│   └── constants.js       # Admin UIDs, platform/AntD colors, status/map metadata
├── core/
│   ├── cache.js           # IndexedDB cache for instant first render
│   ├── state.js           # Central mutable state: items, sortConfig, charts
│   └── utils.js           # Formatters, dates, stars, net cost, escaping
├── services/
│   ├── firestore.js       # onSnapshot listener, CRUD, bulk CSV replace
│   ├── csv.js             # CSV import/export
│   ├── steam.js           # Steam callable wrapper + metadata listener
│   └── recommendations.js # AI recommendations via Firebase AI Logic
├── charts/
│   ├── setup.js           # Chart.js AntD defaults, tooltip factory, rank renderer
│   ├── cost-distribution.js
│   ├── time-distribution.js
│   ├── game-sort.js
│   ├── game-distribution.js
│   ├── monthly-trends.js
│   ├── annual-trends.js
│   └── insights-chart.js
├── ui/
│   ├── auth.js
│   ├── dom-helpers.js     # Shared Segmented control & pressed-state helpers
│   ├── screen-pager.js    # Desktop discrete two-screen animated pager
│   ├── highlights.js      # Screen 1 status distribution & live item highlights
│   ├── dashboard.js
│   ├── modals.js
│   ├── item-form.js
│   ├── data-table.js
│   ├── play-next.js
│   ├── fab.js
│   ├── csv-handlers.js
│   ├── chart-controls.js
│   └── on-this-day.js
└── main.js
```

## Data Flow

`firestore.js` loads cached items from IndexedDB first, then attaches a
Firestore `items` collection `onSnapshot` listener. Each update writes to
`state.items`, refreshes the cache, and triggers the `onDataChange` callback in
`main.js`. KPI cards and charts should read from `state.items`, not from their
own data copies.

`main.js` hashes key item fields to skip unnecessary full chart re-renders.
When adding fields that affect rendered output, include them in that hash.

## Auth Model

Google Sign-In is handled through Firebase Auth. Admin UIDs are hardcoded in
`js/config/constants.js`. Non-admin users get read-only UI: FAB hidden and form
actions actually disabled (`btn.disabled = true` plus a `.readonly-mode-disabled`
class — see `js/ui/auth.js`). Table rows no longer receive `pointer-events: none`,
so visitors can still select and copy text; edits are blocked by the `isAdmin()`
guard in `handleEditItem()`. Admins can add/edit/delete items, import/export CSV,
and run Steam sync.

## Data Model

Core item fields:

`id`, `name`, `type`, `sort`, `status`, `purchaseDate`, `startDate`,
`purchasePrice`, `from`, `playTime`, `passDate`, `sellDate`, `sellPrice`,
`rating`, `episodeCount`, `episodeDuration`, `fullyCompleted`, `remarks`.

Steam fields:

`steam_app_id`, `steam_override`, `steam_last_sync`.

Client-side Firestore doc IDs are stored as `fb_id`.

Important cost rule:

- Unsold Switch physical cartridges are identified by
  `type === 'physical' && !sellDate`.
- Their effective net cost is a fixed `30` yuan estimate.
- Use `netCost(item)` from `js/core/utils.js` for actual/effective spending
  calculations instead of reimplementing `purchasePrice - sellPrice`.
- Use `effectiveRemarks(item)` when display should show the default estimate
  note (`预估值`) for unsold physical cartridges.

Drama items (`type: 'drama'`) calculate `playTime` from
`episodeCount * episodeDuration / 60`.

## Steam Sync

Two paths, same maths:

- **Blaze (default on `main`):** `syncSteamData` is an admin-only callable that
  fetches the Steam library, fuzzy-matches local items, binds `steam_app_id`,
  raises `playTime` when `steam_override !== false`, and checks achievements to
  update `fullyCompleted`. `scheduledSteamSync` runs every 2 days at 4:00 AM CST via
  Cloud Scheduler. Disable any local scheduled sync task when Blaze is active to
  avoid duplicate runs.
- **Spark (`free-tier` fallback):** the Functions backend is not usable (billing
  disabled; Scheduler API returns 403). The browser only shows the last-sync
  line, and `node tools/steam_sync/sync.mjs --apply` does the work from this
  machine. The in-page sync button is hidden when `STEAM_SYNC` is `false`.

Both paths share `functions/steam-sync-core.js` (name matching) and
`functions/steam-playtime.js` (delta maths), so they cannot drift into computing
different playtimes.

## AI Recommendations

The `接下来` modal calls **Firebase AI Logic** (`firebase-ai.js`, model
`gemini-4-hydrogen` via `GoogleAIBackend`) directly from the browser — no Cloud
Function relay or browser-stored DeepSeek API key is needed on either `main`
(Blaze) or `free-tier` (Spark).

Access is gated server-side by two layers:

1. **Single-admin Firebase Auth:** anonymous and email/password sign-in are
   disabled and `disabledUserSignup` is `true`, so only the pre-existing admin
   Google account (`ZPyHfPGUI4elNvRN2Q30ZqfzT6X2`) can sign in and obtain an ID
   token (with Firebase AI Logic Authenticated-Users Mode enforced).
2. **App Check:** `getAI(..., { useLimitedUseAppCheckTokens: FEATURES.APP_CHECK })`
   attaches limited-use reCAPTCHA Enterprise tokens when `FEATURES.APP_CHECK` is
   enabled.

The whole AI column is hidden for non-admins in the UI so visitors see the
full-width backlog list. `js/services/recommendations.js` owns the single prompt
copy (`tools/tests/config-consistency.test.mjs` guards against re-introducing a
Cloud Function duplicate), and `js/services/recommendation-parse.js` holds the
pure parser so it can be unit tested without loading Firebase.

## Known Trade-offs

These are deliberate decisions, **not oversights** — do not "fix" them without
asking first.

- **Tailwind Play CDN** (`index.html:38`). Tailwind's own docs mark the Play CDN
  as unsuitable for production: it compiles CSS at runtime in the browser and
  blocks first paint. The correct fix is a pre-generated static stylesheet,
  which requires running the Tailwind CLI — i.e. a build step, which conflicts
  with this project's zero-build constraint. Resolving it needs a product
  decision (accept the cost, add SRI + `defer`, or vendor a generated CSS file),
  so it stays as-is for now.
- **No Content-Security-Policy header.** The page pulls from roughly nine
  external origins (Firebase, gstatic, Tailwind, Chart.js, Font Awesome, Steam,
  DeepSeek, ui-avatars replacements). Enumerating all of them is error-prone:
  missing one breaks the live site. Deferred deliberately.
- **Local `core.autocrlf` settings are per-machine.** `.gitattributes` pins
  repository line endings to LF, so cross-file consistency checks (the A3 prompt
  diff, the B10 admin-UID test) are not affected by a contributor's local config.

## Standalone Tools

`tools/README.md` is the index (status + dry-run/credential rules). Layout:

```text
tools/
├── README.md
├── bind_steam_ids/
│   ├── bind_steam_ids.js
│   └── bindings.example.json
├── cost_per_hour/
│   ├── cost_per_hour_trend.py
│   └── cost_per_hour_trend.png
├── create_items/
│   ├── create_items.js
│   └── batch.example.json
├── dump_items/
│   └── dump_items.mjs
├── history_email_scrub/
│   ├── history_email_scrub.mjs  # dry-run default; mirror-only email rewrite
│   └── README.md
├── perf_test/
│   └── (Puppeteer performance test scripts)
├── steam_info/
│   ├── steam_info.py
│   └── run.bat
├── steam_sync/
│   ├── sync.mjs        # Spark-plan Steam sync (Firestore REST + Steam Web API)
│   ├── lib.mjs         # pure planning helpers (tested)
│   └── firestore.mjs   # OAuth + proxy-aware REST transport
├── tests/
│   └── (unit tests for core logic using node:test)
├── update_unsold_cost/
│   └── update_unsold_cost.js  (DEPRECATED - see README)
└── update_unsold_physical_estimates/
    ├── update_unsold_physical_estimates.js
    └── repairs.example.json
```

Anything that writes defaults to dry-run; only `--apply` writes. Scripts authenticate
with the Firebase CLI OAuth token, i.e. project-owner credentials that bypass
`firestore.rules` — see `docs/firebase-security.md`.

Tool notes:

- Real tool batches are **local data files**, not tracked code:
  `create_items/batch.json`, `bind_steam_ids/bindings.json` and
  `update_unsold_physical_estimates/repairs.json` are gitignored. Only the
  `*.example.json` placeholders are committed. Never paste a real batch into
  docs, issues, or commit messages.
- `tools/cost_per_hour/cost_per_hour_trend.py` reads the newest
  `game_cost_export_*.csv` and generates a cost-per-hour trend PNG.
- `tools/create_items/create_items.js` reads `batch.json` (`--data` for another
  file) and creates/paches `items`; `newItems` is POSTed, `updates` uses an
  `updateMask`.
- `tools/dump_items/dump_items.mjs` is read-only and prints one line per item.
  `--json` defaults to `tools/dump_items/out/`, which is gitignored.
- `tools/bind_steam_ids/bind_steam_ids.js` patches Steam App IDs from
  `bindings.json` through the Firebase REST API.
- `tools/steam_info/steam_info.py` fetches Steam profile/library data into CSV
  files under `tools/steam_info/output/` (gitignored).
- `tools/steam_sync/sync.mjs` replaces Cloud Scheduler on the Spark plan. It
  dry-runs by default, reads `STEAM_API_KEY` from the env or
  `tools/steam_sync/.env`, and writes through the Firestore REST API with the
  Firebase CLI token. `--games-file` runs it offline against a fixture. All
  outbound requests time out after 30 seconds. The repo does not create a local
  scheduled task.
- `tools/history_email_scrub/` rewrites only author/committer emails, dry-run by
  default, and refuses `--apply` outside a bare disposable mirror. It never
  prints existing addresses and does not purge clones/caches. See its README.
- `tools/tests/` contains unit tests for core logic (`netCost`, CSV parsing and
  import limits, bulk-replace rollback, date parsing, AI JSON parsing) using
  Node's built-in `node:test`.
- `tools/update_unsold_cost/update_unsold_cost.js` is **DEPRECATED**. It violates
  the current database rule (see its README for details).
- `tools/update_unsold_physical_estimates/update_unsold_physical_estimates.js`
  dry-runs by default and repairs the accidental migration that wrote the
  display-only 30 yuan estimate into Firestore `purchasePrice`; its doc-id ->
  price table lives in the gitignored `repairs.json`. The intended rule is:
  database `purchasePrice` stays real; frontend `netCost(item)` applies the
  30 yuan display estimate for unsold physical cartridges.
- CSV import (browser) is capped at 5 MB / 5000 rows, rejects invalid dates,
  out-of-range numbers, duplicate headers/ids and control characters, and
  exports guard leading `= + - @` text against spreadsheet formula injection.
