# Firebase Security Model

> Updated 2026-11-22 for `main` (Blaze / paid-tier mainline). The Spark
> (free-tier) fallback remains on the `free-tier` branch (`docs/free-tier-plan.md`).

## Overview

The app uses Firebase Authentication, Cloud Firestore, and (on `main` / Blaze)
Cloud Functions + Cloud Scheduler. The real security boundaries are server-side:
`firestore.rules`, Firebase Auth + `ADMIN_UIDS` checks in Cloud Functions,
per-admin rate limits (`claimFunctionQuota`), and Secret Manager. Everything in
the browser UI is UX, not enforcement.

## Security Layers

### 1. Firebase Authentication (Single-Admin Locked)

- Google Sign-In via Firebase Auth (`signIn.anonymous` and `signIn.email` disabled)
- `client.permissions.disabledUserSignup: true` prevents any new account
  creation — only the pre-existing admin UID (`ZPyHfPGUI4elNvRN2Q30ZqfzT6X2`)
  can obtain an ID token
- Admin UIDs hardcoded in `js/config/constants.js` (`ADMIN_UIDS`)
- Non-admin users are restricted client-side: FAB hidden, form actions actually
  disabled (`btn.disabled = true` + `.readonly-mode-disabled`, set by
  `js/ui/auth.js`)

### 2. Firestore Rules (Server — the real boundary)

Rules live in `firestore.rules` and are deployed through `firebase.json`.

- **Read**: anyone, authenticated or not, can read `items`, `steamPlaytimeMonths`
  (and its `apps` subcollection) and `steamPlaytimeState`
- **Write**: only an authenticated user whose UID matches the hardcoded admin UID
  can write `items` and the whitelisted `metadata/*` documents
- **`steamPlaytime*` writes are denied to every client** (`allow write: if false`).
  Only privileged credentials — the local sync script running with the Firebase
  CLI's project-owner OAuth token — can write them
- **Default**: everything not matched above is denied

> Because `tools/steam_sync/sync.mjs` authenticates as the project owner, it
> **bypasses these rules entirely**. That is why it dry-runs by default and only
> writes with `--apply`. Never point it at a project you do not own.

### 3. App Check — enabled on `main` (Blaze), disabled on `free-tier` (Spark)

On `main` (Blaze):

- `firestore.googleapis.com` App Check enforcement is `ENFORCED`.
- The browser initializes App Check with `ReCaptchaEnterpriseProvider`
  (`FEATURES.APP_CHECK = true`, site key `6LfMY1YtAAAAABgEaJfHAA5dnQAX-5lThSZT-Bf3`),
  with allowed domains covering `game-data-dashboard.web.app`,
  `game-data-dashboard.firebaseapp.com`, and `game.netizen-dino.fun`.
- `syncSteamData` (`onCall`) sets `enforceAppCheck: true` and
  `consumeAppCheckToken: true` (`httpsCallable` passes
  `limitedUseAppCheckTokens: FEATURES.APP_CHECK`), and Firebase AI Logic uses
  `useLimitedUseAppCheckTokens: FEATURES.APP_CHECK`.
- On `localhost` / `127.0.0.1`, setting `localStorage.firebase_appcheck_debug_token`
  wires `self.FIREBASE_APPCHECK_DEBUG_TOKEN` for local testing.
- A non-blocking health check (`verifyAppCheckToken`) surfaces a banner in
  `#app-status` if the visitor's network cannot obtain a reCAPTCHA Enterprise
  token (e.g., if `www.google.com` is blocked).

*(On the `free-tier` Spark fallback branch, `FEATURES.APP_CHECK` stays `false`,
and if needed Firestore enforcement can be switched back to `UNENFORCED` per
`docs/free-tier-plan.md` §2.1.)*

### 4. Cloud Functions (`main` / Blaze active path)

On `main` (`firebase.json` includes `"functions": { "source": "functions" }`),
two functions back Steam sync (AI recommendations now call Firebase AI Logic
directly from the browser):

- **`syncSteamData`** (`onCall`, `maxInstances: 1`, `concurrency: 1`)
- **`scheduledSteamSync`** (`onSchedule`, every 2 days `04:00 Asia/Shanghai`)

Server-side controls enforced by `functions/index.js`:

- **Auth & admin gate**: `syncSteamData` checks `request.auth` and
  `ADMIN_UIDS.includes(request.auth.uid)` before accessing secrets or Steam APIs.
- **Rate limits**: `claimFunctionQuota` enforces per-admin cooldown and daily caps
  in `functionRateLimits` (`steamSync`: 10m cooldown / 12/day), with expired
  records purged during scheduled sync.
- **Secrets**: `STEAM_API_KEY` lives in Firebase Secret Manager.
- **Timeouts**: outbound Steam HTTP requests enforce an explicit 20s timeout.
- **Admin SDK writes**: Cloud Functions write `steamPlaytime*` and `metadata/*`
  server-side; client writes to `steamPlaytime*` remain denied in `firestore.rules`.

*(If running on the `free-tier` Spark fallback branch instead, Cloud Functions are
disabled and `tools/steam_sync/sync.mjs` handles Steam sync locally.)*

### 5. Client-Side UI (Defense in Depth)

- Admin-only actions are hidden from non-admin users (Steam sync button, AI panel)
- Client-side hiding is NOT a security boundary — it is UX only
- True security relies on Firestore Rules

## Client-Side Data Handling

- **CSV import** (`js/services/csv-parse.js`) runs before any Firestore write.
  It caps input at 5 MB / 5000 rows / 64 columns, rejects duplicate headers and
  ids, invalid dates, out-of-range numbers and control characters, and reports
  skipped rows instead of silently dropping them.
- **CSV export** prefixes leading `= + - @` text with an apostrophe so Excel and
  Sheets render it as text rather than executing it. Import removes that guard,
  so the stored value is unchanged.
- **Bulk replace** suppresses intermediate renders while it deletes/inserts, but
  it keeps the newest Firestore snapshot that arrived during the import and
  applies it afterwards. Dropping that snapshot left the table and charts stuck
  on pre-import (or mid-delete) data.
- **Firebase AI Logic** calls `gemini-4-hydrogen` directly from the admin's
  browser via `generateContentStream` (`ThinkingLevel.LOW` / `MEDIUM`), guarded
  server-side by single-admin Firebase Authentication (`Authenticated-Users Mode`
  enforced) and App Check (`useLimitedUseAppCheckTokens`), with an explicit
  120s/180s abort timeout. No API key is stored in `localStorage`.

## Repository Hygiene (2026-10-25 maintenance)

A full working-tree + all-history **file/blob** scan found no private keys,
service-account JSON, Steam API key, DeepSeek key, cloud tokens or personal email
addresses in file contents (the scrub tests use a synthetic `example.invalid`
fixture). The only credential-shaped strings are:

- the Firebase **web API key** in `js/config/firebase.js` (public client config,
  not a private key);
- the Firebase CLI's **installed-app OAuth client id/secret** in the local tools
  (shipped publicly inside `firebase-tools`, not a user secret).

A separate audit of **git commit metadata** found one private address reused as
author/committer across all 89 commits. The value is deliberately not reproduced
in this repository. The one annotated tag also has a tagger email outside the
author/committer scope. `tools/history_email_scrub/` is a dry-run-by-default tool
that rewrites author/committer emails only, in an isolated bare mirror, and
verifies trees/names/dates/messages; it has **not** been run against this repo.
Rewriting refs cannot remove the address from existing clones, forks, reflogs or
hosting caches.

Real data batches are now data, not code: `tools/create_items/batch.json`,
`tools/bind_steam_ids/bindings.json` and
`tools/update_unsold_physical_estimates/repairs.json` are gitignored, with
`*.example.json` placeholders committed. `tools/dump_items/out/` and
`tools/steam_info/output/` are ignored too. Historical game names, prices and
Steam IDs that were already committed stay in git history by design — they are
the same data the public dashboard shows. The email metadata is the exception:
see `docs/archive/security-report-2026-10-25.md` for the scrub plan.

## Key Principle

The client-side read-only UI is a convenience, not a security measure. Always
enforce write permissions at the Firestore level.
