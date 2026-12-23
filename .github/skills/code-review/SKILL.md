---
name: code-review
description: Project-specific conventions and pitfalls to check for when reviewing pull requests in this repository. Use this whenever reviewing a pull request or diff in this codebase.
---

This is a Next.js 16 (App Router) site for musician Kelso Kelly. The full
architecture is documented in `CLAUDE.md` and `AGENTS.md` at the repo root —
read those first for broader context. This skill lists the things generic
review misses because they're specific to this codebase.

## Postgres, not Google, is the source of truth for pages

`src/lib/content-sync/` syncs Google Calendar/Drive/Sheets into Postgres
(Neon), and pages read only from Postgres (`src/lib/shows/` for shows,
`src/lib/videos/` for videos, `src/lib/db.ts` for the rest). Flag any change that:

- Has a page or component fetch data directly from a Google API instead of
  from the database — that breaks the "database is the source of truth"
  boundary.
- Adds a new synced field/table without also adding a migration in
  `db/migrations/` and updating the corresponding `Db*` interface in `src/lib/db.ts`.

## Migrations run on the live database when the PR merges

`scripts/migrate.js` applies new files in `db/migrations/` during the
production build, while the previous version of the site is still serving.
Flag a migration that:

- Drops, renames or changes the type of something the code on `main` still
  uses, or adds a `NOT NULL` column without a default. That has to wait for a
  later PR.
- Edits, renames or deletes a file that is already on `main`. Databases that
  have had it won't run it again.
- Contains `BEGIN`, `COMMIT` or `CREATE INDEX CONCURRENTLY`. All pending files
  run in one transaction.

## The upsert change-detection pattern must be preserved

Every `upsert*` function in `src/lib/content-sync/store.ts` (`upsertShow`,
`upsertPhoto`, `upsertVideo`) uses the same shape:

```sql
INSERT INTO table (...) VALUES (...)
ON CONFLICT (natural_key) DO UPDATE SET ...
WHERE table.col IS DISTINCT FROM EXCLUDED.col OR ...
RETURNING (xmax = 0) AS inserted
```

The `WHERE ... IS DISTINCT FROM` clause is intentional: it skips the UPDATE
(and the `updated_at` bump) when nothing actually changed, and callers rely
on the `'created' | 'updated' | 'unchanged'` result to build sync summaries.
When reviewing a diff that adds a new upsert function or adds a column to an
existing one:

- Confirm the `WHERE` clause covers every column being updated (a missed
  column means changes to that column alone won't be detected).
- Confirm the function still returns the three-state `WriteAction`, not just a
  boolean.

## Every content type follows the same sync rules

`runContentSync` in `src/lib/content-sync/run.ts` holds the rules for shows,
photos and videos (listed under "Sync System" in `CLAUDE.md`). Flag a change
that:

- Gives one content type its own version of a rule instead of changing it for
  all three.
- Stops the run at the first bad item, or reports success when an item failed.
- Lets a run remove items after a failed or partial Source listing, or
  weakens the Removal guard. Bulk removals are usually a sign of a pagination
  or API bug, not real user intent.
- Throttles push or manual runs. Only cron runs are throttled.
- Imports `image-optimizer` statically (every sync route would load sharp).

## API routes: auth and response shape

Sync/cron/webhook routes under `src/app/api/` authenticate via
`CRON_SECRET` as a Bearer token (see the `Route Handler with Auth` pattern in
AGENTS.md). Check that:

- New cron/sync endpoints call `denyUnlessAuthorized(request, 'CRON_SECRET')`
  (or the equivalent webhook verification) before doing any work.
- API routes return JSON with an explicit status code, including on the
  error path (`{ success: false, message }` with a non-200 status), not a
  thrown error left unhandled.
- Push receiver routes (`webhook-*`) only call `pushReceiver.receive()`.
  Checks, activity and the answer to Google belong in
  `src/lib/push-receiver/`. Content sync emails about its own failures.
- `webhook-drive-videos` intentionally only triggers a GitHub Actions
  `workflow_dispatch` and does not perform the video upload itself (YouTube
  uploads must run in GitHub Actions, not a Vercel function, due to
  OAuth-only upload auth and function timeout limits) — don't "fix" it by
  inlining the upload.

## Server Components by default

Per CLAUDE.md/AGENTS.md, components are Server Components unless they use
hooks, event handlers, or browser APIs. When reviewing a new/changed
component:

- Question any `"use client"` directive that isn't clearly justified by
  interactivity, hooks, or a browser-only API — prefer pushing the
  client boundary down to the smallest leaf component that needs it.
- Confirm data fetching in Server Components uses direct `async`/`await`
  against `src/lib/shows/`, `src/lib/videos/` or `src/lib/db.ts` helpers
  rather than a client-side `fetch` to an internal API route.
- Server Components with fallible data fetches should degrade gracefully
  (empty array/fallback UI on error), not crash the page — see the
  `graceful degradation` pattern in AGENTS.md.

## TypeScript and naming conventions

- Exported functions should have explicit return types.
- Prefer `interface` for object shapes, `type` for unions/intersections.
- No `any` — use `unknown` or a proper type instead.
- Database row types are named `Db*` (`DbEvent`, `DbPhoto`, `DbVideo`,
  `DbSyncLog`) and live in `src/lib/db.ts`; a new table should follow the
  same naming and be added there, not redefined ad hoc elsewhere.
- Imports are ordered: external packages, then `@/*` absolute imports, then
  relative imports. Use the `@/*` path alias instead of deep relative paths
  (`../../../lib/db`).

## Image pipeline

New photos go through `downloadFile` → `optimizeImage` (Sharp, resize to
max 1920px, WebP, 85% quality) → Vercel Blob upload, in that order (see
`src/lib/content-sync/blob-photo-assets.ts` and `src/lib/image-optimizer.ts`).
Existing photos intentionally skip re-download/re-optimize/re-upload and
only refresh metadata — flag a change that re-processes existing photos on
every sync, since that's an expensive, deliberately-avoided cost.

## Non-goals for this skill

Don't re-review formatting/lint issues that `npm run lint` and
`npx tsc --noEmit` already catch, and don't flag the repo's git workflow
(feature branches, no direct pushes to `main`) — that's enforced by
process, not something a diff review can fix.
