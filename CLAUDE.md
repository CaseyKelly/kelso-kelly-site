# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A Next.js 16 website for musician Kelso Kelly featuring:

- Event calendar synced from Google Calendar
- Photo gallery synced from Google Drive
- Video gallery synced from Google Sheets
- Automated webhooks for real-time content updates
- PostgreSQL database (Neon) for data storage
- Vercel Blob Storage for optimized images
- Contact form with email functionality (Resend)

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Neon PostgreSQL, Google APIs, Resend

## Commands

### Development

```bash
npm run dev          # Start dev server on http://localhost:3000
npm run build        # Production build
npm start            # Start production server
npm run lint         # Run ESLint
npm run typecheck    # Type check (tsc --noEmit)
npm run format       # Format with Prettier (format:check to verify only)
```

Node 26 (`engines.node` in `package.json`, which CI also reads), with the npm 11 it ships. Install with `npm ci`; never hand-edit `package-lock.json`, regenerate it with `npm install`.

### Testing

```bash
npm test                 # Vitest unit tests (no database needed)
npm run test:coverage    # Unit tests with v8 coverage (what CI runs)
npm run test:integration # DB integration tests against a real Postgres
npm run test:e2e         # Playwright E2E against a production build
```

- **Unit tests** (`*.test.ts(x)`) live next to their source. They run in the Node environment by default; component tests opt into jsdom with a `// @vitest-environment jsdom` docblock. Run one file with `npm test -- path/to/file.test.ts`.
- **Integration tests** (`*.integration.test.ts`, `vitest.integration.config.ts`) run the real SQL (`src/lib/db.ts`, the modules' `store.ts` files, `scripts/migrate.js` and the YouTube upload script) against Postgres. They need `TEST_DATABASE_URL` (defaults to `postgresql://postgres:postgres@localhost:5432/postgres`, e.g. `docker run --rm -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17`). Global setup applies `db/migrations/`, truncates the app tables, and starts `scripts/neon-http-bridge.js`, which speaks Neon's `/sql` HTTP protocol over `pg` so the Neon driver works against plain Postgres. Files run serially because they share one schema.
- **E2E tests** (`e2e/*.spec.ts`) need the same Postgres. Playwright's `webServer` runs `scripts/e2e-server.js`, which seeds the DB from `db/migrations/` + `db/test-seed.sql`, starts the bridge, then runs `next build` and `next start` on port 3000 (so a run takes a few minutes). In a sandbox with a preinstalled Chromium, set `PW_CHROMIUM_PATH` to its executable instead of running `npx playwright install`.

### Before you push

Run what CI runs and push only when all of it passes:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:integration # needs Postgres (see above)
npm run build            # needs RESEND_API_KEY, RESEND_FROM_EMAIL, CONTACT_EMAIL set (placeholders are fine)
npm run test:e2e         # needs Postgres; builds the app itself
```

`npm run format` rewrites files in place. The one-time Prettier reformat is listed in `.git-blame-ignore-revs`; run `git config blame.ignoreRevsFile .git-blame-ignore-revs` so local `git blame` skips it.

### Claude code review

`.github/workflows/claude-code-review.yml` reviews each non-draft PR to `main` once (on open or ready-for-review) with the `mattpocock-skills:code-review` skill and posts one PR comment. Add the `claude-review` label to re-review after more pushes; the job removes it again. Fork and bot (Renovate) PRs are skipped. It runs on the repo owner's Claude Max subscription through the `CLAUDE_CODE_OAUTH_TOKEN` repository secret (create it with `claude setup-token`, save it with `gh secret set CLAUDE_CODE_OAUTH_TOKEN`; it lasts about a year), so reviews count against the subscription's usage limits rather than API credits. Without the secret, or when the usage limit is hit mid-review, the job fails and prints Claude's error; add the label later to retry. It also fails if Claude exits without running or without posting the review comment. The plugin and action are pinned to commits; bump them deliberately.

## Architecture Overview

### Data Flow Architecture

The site uses a **webhook-based sync architecture** where Google services are the source of truth:

1. **Google Services → Database**: Content is synced from Google Calendar, Drive, and Sheets to PostgreSQL
2. **Database → Pages**: Next.js pages read from the database (server-side)
3. **Webhooks + Cron**: Real-time updates via webhooks + fallback cron jobs

**Key principle**: Database is the source of truth for the website. Google services sync TO the database, pages read FROM the database.

### Sync System

`src/lib/content-sync/` owns content sync (terms in `CONTEXT.md`). `contentSync.run(type, request)` is the only entry point, with `type` one of:

- **`'shows'`**: Google Calendar → `events` table (logged to `sync_log` as `calendar`). An event with no location gets one from `src/data/known-venues.ts` if its title names a Known venue
- **`'photos'`**: Google Drive folder → optimized image in Vercel Blob → `photos` table
- **`'videos'`**: Videos sheet → `videos` table, in the sheet's row order. If the headings aren't where `src/lib/videos/sheet-layout.ts` expects them, the run fails and nothing changes

Every type follows the same rules, in `run.ts`:

1. **Throttle**: a cron run is skipped if a run of that type completed in the last 5 minutes. Push and manual runs always go ahead.
2. **List** the whole Source. If that fails, nothing is written or removed.
3. **Write** each item. One that fails is reported and counted, the rest carry on, and the run fails at the end. A show with no start in Google Calendar fails this way, so the site keeps what it already had for it. A video whose row has no usable YouTube link fails too. If it was on the site, it is removed under rule 4 until the row is fixed. New photos not started within the time budget (`budgetMs`, 45s by default) are deferred to the next run.
4. **Remove** what the Source no longer lists, unless the Removal guard holds it: 5 or more items and over 20% of what's stored, or an empty listing. A held removal doesn't fail the run. It is logged as `removals_held`, reported to Sentry on every run, and emailed when the previous run wasn't holding any. To apply it, `POST` to the sync route with `?release-held-removals=true`.

When runs of a type start failing, whether one item failed or the whole run, content sync sends a `sync_failed` alert email that lists what failed and why. It sends one email per spell of failures, plus one if failing items turn into the whole run failing: `store.lastRun()` checks whether the previous run in `sync_log` failed and was emailed about. A failed run's `sync_log` message ends in `(failure emailed)`, or `(whole run failure emailed)`, once that email has gone out. Without it, the next failed run sends one. If the database is down none of that can be checked, so every failed run sends an email. Every failure also goes to Sentry.

`run()` never rejects. It returns a `SyncResult` (`success`, `outcome`, `message`, `details`). `request.trigger` (`'webhook' | 'cron' | 'manual'`) is written to `sync_log.triggered_by`; the sync routes' GET handlers use `syncTriggerFor(request)` (`'cron'` for `user-agent: vercel-cron`).

The module owns its SQL (`store.ts`), not `db.ts`, which only prunes old `sync_log` rows. It has two seams, each with a production adapter and a fake: a `ContentSource` per type (`google-sources.ts`) and `PhotoAssets` (`blob-photo-assets.ts`). The integration tests run it against real Postgres with the fakes. `image-optimizer` must only be loaded with `await import()`, so only photo runs load sharp; ESLint enforces this.

### Database Patterns

All database operations use the Neon serverless driver with SQL template tags. Key patterns:

**Upsert with change detection**: The `upsert*` functions in `src/lib/content-sync/store.ts` (e.g., `upsertShow`, `upsertPhoto`) use `ON CONFLICT ... DO UPDATE` with a `WHERE` clause that only updates if data has changed:

```sql
ON CONFLICT (google_event_id)
DO UPDATE SET ...
WHERE events.title IS DISTINCT FROM EXCLUDED.title OR ...
RETURNING (xmax = 0) AS inserted
```

This pattern:

- Returns `'created'` if row was inserted
- Returns `'updated'` if row was modified
- Returns `'unchanged'` if data hasn't changed (skips the UPDATE, preventing unnecessary `updated_at` changes)

**Migrations**: `db/migrations/*.sql` is the only definition of the schema. To change it, add a file with the next number (`002_add_something.sql`). Merging to `main` applies it: Vercel's `buildCommand` runs `scripts/migrate.js` before `next build`, and `schema_migrations` records which files a database has had. If one fails, none are applied, the build fails and the live site stays up. The integration and E2E tests build their databases from the same files.

- **Only add.** The live code keeps running against the new schema until the build finishes, or for longer if the build fails or is rolled back. Add tables and nullable or defaulted columns. Drop or rename something in a later PR, once no live code uses it.
- **Never edit or renumber a merged file.** Databases that have already had it won't run it again.
- **No `BEGIN`, `COMMIT` or `CREATE INDEX CONCURRENTLY`.** All pending files run in one transaction.
- **Previews don't migrate**, because they use the live database. Neither does an unmerged branch promoted to production. Code in a PR has to cope with its migration not being there yet, or its preview will show errors.

**Shows**: `src/lib/shows/` reads the `events` table for the pages, not `db.ts`. Its `Show` has every date and time already worked out in Mountain Time, so pages never parse `date` or `time` themselves. A timed show with no usable end time (`events.ends_at`) shows only its start, and the countdown and calendar links assume it lasts three hours. `getUpcomingShows()` and `getPastShows()` split on the Mountain Time date and sort by start time. Client code imports `@/lib/shows/countdown`, because the index loads the database driver.

**Videos**: `src/lib/videos/` reads the `videos` table for the pages, not `db.ts`, and gives each `Video` its YouTube ID. `youtubeVideoId()` is the only code that reads a YouTube link. The sheet's first video is the Featured video. `sheet-layout.ts` says where the sheet's columns are, for both the sync and the upload script. The script runs in plain Node and also loads `youtube.ts`, so neither file can import anything. The sheet's Category and Order columns aren't used.

**Type safety**: Database results are typed using interfaces like `DbEvent`, `DbPhoto`, `DbVideo` defined in `src/lib/db.ts`.

### API Routes Structure

```
src/app/api/
  sync-calendar/route.ts    # Manual calendar sync trigger
  sync-photos/route.ts       # Manual photo sync trigger
  sync-videos/route.ts       # Manual video sync trigger
  webhook-calendar/route.ts  # Push receiver for the show calendar
  webhook-drive/route.ts     # Push receiver for the photos folder
  webhook-drive-videos/route.ts # Push receiver for the videos folder - triggers GitHub Actions, doesn't sync in-request
  contact/route.ts           # Contact form submission handler
  events/[id]/ics/route.ts   # Public .ics download for one show ("Add to calendar")
  cron/reconcile-webhooks/   # 12-hourly webhook channel reconcile: renew, create missing, retire duplicates/stale (Vercel cron)
  cron/cleanup-sync-logs/    # Daily sync_log cleanup (Vercel cron)
  webhooks/setup/            # Initial webhook setup endpoint
  webhooks/status/           # Registered webhooks with expiry info, plus per-endpoint delivery activity
  webhooks/cleanup/          # Stop all webhooks, optionally re-create them
  revalidate/                # Manual ISR revalidation trigger
```

`denyUnlessAuthorized()` (`src/lib/route-access.ts`) checks that the caller sent `Authorization: Bearer <secret>`, where the secret is:

- `CRON_SECRET` for the sync and cron routes
- `WEBHOOK_SETUP_SECRET` for `/api/webhooks/{setup,status,cleanup}`. `GET` on setup and cleanup is open and only describes the endpoint.
- `REVALIDATE_SECRET` for `/api/revalidate`

If the env var is unset, the route refuses every request and logs a warning. To call these routes locally, set the secret in `.env.local`.

`POST` to a sync route with `?release-held-removals=true` also applies the removals the Removal guard is holding.

The push receivers (`webhook-calendar`, `webhook-drive`, `webhook-drive-videos`) each pass the request and their Watch target to `pushReceiver.receive()`; see "Push receivers" below.

`/api/contact` drops bot submissions with a fake 200 (honeypot field `website` filled in, or `formElapsedMs` missing or under 3s; see `src/lib/contact-spam.ts`) and rate limits real ones to 5 per IP per hour via the `contact_rate_limits` table (one atomic upsert, fails open on DB errors). Messages that read like spam (`src/lib/suspected-spam.ts`: sales pitches, more than two links or link code, a link in the name, mostly non-Latin text) are still sent, with `[Suspected spam]` in the subject and their links removed, so a wrong guess can't lose a booking. Gmail filters match that prefix, so don't reword it.

Code that catches its own errors (content sync runs, push receivers, the reconcile and sync-log cleanup crons, contact email) reports them with `reportError()` from `src/lib/report-error.ts`, which tags the Sentry issue with an `area` (a `ReportArea` union, so typos can't split tags). A content sync run reports each item that fails. Next.js never sees errors that are caught and turned into a JSON response, so without this call they would never reach Sentry. The server and edge Sentry configs also forward `console.warn`/`console.error` to Sentry Logs through `consoleLoggingIntegration`. Vercel keeps runtime logs for about a day, so this keeps webhook rejections and sync failures searchable for longer. Never `console.warn`/`console.error` contact form contents.

Every cron in `vercel.json` has a Sentry cron monitor in `src/lib/cron-monitor.ts` (`CRON_MONITORS`, whose schedules a test keeps in sync with `vercel.json`). Route `GET` handlers check auth first, then run the job through `withCronMonitor()`, which only checks in for `user-agent: vercel-cron` requests and marks the check-in failed on a non-2xx response or a `success: false` body.

### Route Groups

The `(site)` route group in `src/app/(site)/` contains public pages and shares a common layout (`layout.tsx`). This allows for a consistent header/footer without affecting API routes.

### Image Optimization Flow

Photos from Google Drive go through a multi-step process:

1. Download via `downloadFile()` from `src/lib/google-drive.ts`
2. Optimize using Sharp in `src/lib/image-optimizer.ts` (resize to max 1920px, convert to WebP, 85% quality)
3. Upload to Vercel Blob Storage with public access
4. Store the blob URL in the database

Existing photos skip steps 1-3 during sync to avoid expensive re-processing.

### Environment Variables

Required for local development (`.env.local`):

```
DATABASE_URL                      # Neon PostgreSQL connection string
GOOGLE_SERVICE_ACCOUNT_EMAIL      # Service account email
GOOGLE_PRIVATE_KEY                # Service account private key
GOOGLE_CALENDAR_ID                # Calendar to sync from
GOOGLE_DRIVE_PHOTOS_FOLDER_ID     # Photos folder ID
GOOGLE_DRIVE_VIDEOS_FOLDER_ID     # Videos folder ID — also used by the Next.js app to set up the videos Drive webhook (see below)
GOOGLE_VIDEOS_SHEET_ID            # Videos spreadsheet ID
CRON_SECRET                       # Bearer token for the cron and sync routes
WEBHOOK_SETUP_SECRET              # Bearer token for /api/webhooks/{setup,status,cleanup}
REVALIDATE_SECRET                 # Bearer token for /api/revalidate
RESEND_API_KEY                    # Resend API key for emails
RESEND_FROM_EMAIL                 # Sender address, on a domain verified in Resend. onboarding@resend.dev only delivers to the Resend account's owner
CONTACT_EMAIL                     # Who gets contact form messages: Casey, who forwards the real ones to Kelso
ALERT_EMAIL                       # Recipient for alert emails (failing syncs, held removals, channel problems); without it none are sent. Only production sends them
SENTRY_DSN                        # Sentry DSN, server/edge runtimes (org: caseykelly, project: sentry-casey-kelly)
NEXT_PUBLIC_SENTRY_DSN            # Same Sentry DSN, exposed to the browser bundle
NEXT_PUBLIC_POSTHOG_KEY           # Optional: PostHog project API key. Set only in Vercel's Production environment (see Analytics)
SITE_URL                          # Optional: base URL of this deployment, for webhook notifications, alert emails and the YouTube upload script (defaults to https://kelso-kelly-site.vercel.app)
```

Required as a Vercel env var only (build-time, not needed for `npm run dev`):

```
SENTRY_AUTH_TOKEN                 # Sentry auth token for uploading source maps during build — create at sentry.io/settings/account/api/auth-tokens/
```

Required as a GitHub Actions secret too (in addition to the Vercel env var above) for the Drive → YouTube upload pipeline — see `scripts/sync-drive-videos-to-youtube.js`:

```
GOOGLE_DRIVE_VIDEOS_FOLDER_ID      # Same value as the Vercel env var — Drive folder watched for new raw video files
YOUTUBE_CLIENT_ID                 # OAuth client (Desktop app type) for YouTube uploads
YOUTUBE_CLIENT_SECRET             # OAuth client secret
YOUTUBE_REFRESH_TOKEN             # One-time-obtained refresh token, see scripts/get-youtube-refresh-token.js
CRON_SECRET                       # Same value as the Vercel env var; after adding a video to the sheet the script calls /api/sync-videos so it shows on the site immediately (without it, the site picks it up on the next 4-hourly sync)
```

The YouTube Data API doesn't accept service-account auth for uploads, so this pipeline runs as a scheduled GitHub Actions workflow (`.github/workflows/sync-drive-videos-to-youtube.yml`), not a Vercel function — uploads can be slow/large enough to risk a function timeout.

Required as a Vercel env var (in addition to the above) so the videos Drive webhook can trigger that workflow instantly instead of waiting for its 6-hour cron:

```
GITHUB_ACTIONS_TOKEN                # Fine-grained GitHub PAT, Actions:read+write on this repo only
```

`/api/webhook-drive-videos` receives the Drive push notification and calls GitHub's `workflow_dispatch` API — it does not perform the upload itself. The workflow runs one at a time (its `concurrency` group): a video is recorded in `youtube_uploads` only after it uploads, so overlapping runs would upload it twice. The script records an upload before it adds the video's sheet row, and sets `youtube_uploads.in_sheet` once the row is there. If adding the row fails, the next run adds it without uploading again. GitHub keeps only the newest waiting run and shows the ones it replaced as cancelled.

### Webhook channels

`src/lib/webhook-channels/` owns the whole lifecycle of Google push-notification channels (terms in `CONTEXT.md`). The Watch targets come from env: `GOOGLE_CALENDAR_ID`, `GOOGLE_DRIVE_PHOTOS_FOLDER_ID` and `GOOGLE_DRIVE_VIDEOS_FOLDER_ID`, with endpoints built from `SITE_URL` (optional; defaults to `https://kelso-kelly-site.vercel.app`). `webhookChannels.reconcile()` makes the live channels match those targets: it renews any channel with under 18h left (new channel first, then stops the old one), creates one for any target that has none, and retires duplicates and channels for unconfigured targets or old endpoints. `/api/cron/reconcile-webhooks` runs it every 12 hours, so adding a folder env var takes effect within 12 hours; `POST /api/webhooks/setup` (with `WEBHOOK_SETUP_SECRET`) runs it immediately and is safe to repeat.

The module owns the `webhook_channels` SQL (`store.ts`), not `db.ts`. Google sits behind the `ChannelProvider` interface: `google-provider.ts` in production, `fake-provider.ts` in the integration tests, which run the module against real Postgres.

### Push receivers

`src/lib/push-receiver/` handles every message Google sends to the three endpoints (terms in `CONTEXT.md`). `pushReceiver.receive(request, target)` checks the message, records it, starts the target's work and returns the answer:

| Message                                                               | Work started                                                                           | Answer                      |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------- |
| Handshake (`X-Goog-Resource-State: sync`) with a valid channel token  | None                                                                                   | 200                         |
| Handshake with a bad token, or a notification from an unknown channel | None                                                                                   | 403                         |
| Verified push notification, whatever kind of change it reports        | `contentSync.run('shows')`, `contentSync.run('photos')` or the YouTube upload workflow | 200, even if the work fails |
| The channel couldn't be checked (e.g. the database is down)           | None                                                                                   | 503, so Google retries      |

- **Checking a notification.** `webhookChannels.verify(headers, target)` looks for a `webhook_channels` row with the message's `X-Goog-Channel-ID` and `X-Goog-Resource-ID` that serves that Watch target. A forged POST can't start work, and a videos channel can't trigger the photos endpoint.
- **Checking a handshake.** Google sends it before the new channel's row is saved, so there is no row to look for. The receiver checks the channel token instead, an HMAC of the channel ID keyed by `GOOGLE_PRIVATE_KEY` (`src/lib/webhook-token.ts`). Every `watch()` sends one, and Google echoes it back in `X-Goog-Channel-Token`.
- **When work fails.** Content sync reports and emails its own failures. If the YouTube upload can't be started, the receiver reports it to Sentry under `webhook-drive-videos` and sends a `push_failed` alert email.
- **Activity.** `store.ts` owns the `webhook_activity` SQL. Each endpoint has one row with its last handshake, notification and rejection, plus counts. Rows are per endpoint, not per channel, because renewal replaces channels (Drive channels last 24 hours, calendar channels 7 days). `/api/webhooks/status` returns them as `activity`, which shows whether Google is still delivering.

### Vercel Cron Jobs

Configured in `vercel.json`:

- **Every 12 hours**: Reconcile webhook channels (`/api/cron/reconcile-webhooks`)
- **Daily (00:00 UTC)**: Delete sync logs older than 30 days (`/api/cron/cleanup-sync-logs`)
- **Every 2 hours**: Sync calendar events (`/api/sync-calendar`)
- **Every 6 hours**: Sync photos (`/api/sync-photos`)
- **Every 4 hours**: Sync videos (`/api/sync-videos`)

Webhooks provide real-time updates; cron jobs serve as a fallback mechanism.

### Analytics

`src/lib/analytics.ts` sends product analytics to PostHog, and is the only file that imports `posthog-js`. Page views, clicks and session recordings are automatic. Anything else goes through `track()`, with its properties listed in `AnalyticsEvents`; today that's only `booking_request_sent`.

- It is off unless `NEXT_PUBLIC_POSTHOG_KEY` is set. Set it only for Vercel's Production environment, so local, preview and CI traffic stays out of the data. The key is built into the client, so a change needs a redeploy.
- The PostHog project is shared with FantasyPhish, because the free plan allows one project. Filter on `$host` to see one site.
- Never send what a visitor types into the contact form. Recordings mask every form field; put `ph-mask` on any other element that shows personal details.
- Nothing loads for visitors with Do Not Track on.

## Code Style

### Path Aliases

Use `@/*` for absolute imports: `@/components`, `@/lib`, `@/types` (configured in `tsconfig.json`).

### TypeScript Rules

- Explicit return types for exported functions
- Interface over type for object shapes
- Avoid `any`, prefer `unknown` or proper types
- Use optional chaining (`?.`) and nullish coalescing (`??`)

### React Components

- **Server Components by default** (Next.js 16 App Router)
- Only add `"use client"` when using hooks, event handlers, or browser APIs
- Fetch data directly in Server Components using async/await

### Database Types

Prefix database types with `Db`: `DbEvent`, `DbPhoto`, `DbVideo` (defined in `src/lib/db.ts`)

### Error Handling

- **API Routes**: Return JSON with appropriate status codes
- **Server Components**: Use graceful degradation (empty arrays, fallback UI)
- **Library functions**: `contentSync.run()` returns a `SyncResult` instead of throwing

### Import Order

1. External packages (React, Next.js, third-party)
2. Internal absolute imports using `@/` alias
3. Relative imports (if needed)

## Git Workflow

**CRITICAL**: Never commit or merge directly to `main` branch.

### Required workflow:

1. Create feature branch: `git checkout -b feature/descriptive-name`
2. Make changes and commit to feature branch
3. Push branch: `git push -u origin feature/descriptive-name`
4. Create PR: `gh pr create`
5. Merge via GitHub PR interface (never locally)

Branch naming: `feature/`, `fix/`, `refactor/`, `docs/`

## Key Files

- `src/lib/db.ts` - Database connection, types, page queries, and rate-limit queries
- `src/lib/content-sync/` - Content sync for shows, photos and videos: run rules, sync SQL, Google adapters
- `src/lib/deployment-config.ts` - Settings read from env vars: `siteUrl()` and which Drive folder has which role. The YouTube upload script loads it in plain Node, so it can't import anything. The public address, `https://www.kelsokellymusic.com`, is `siteConfig.url` in `src/data/site-config.ts`
- `src/lib/google-auth.ts` - `googleAuth(scopes)`: service account auth for every Google API the app calls
- `src/lib/google-calendar.ts` - Google Calendar API integration
- `src/data/known-venues.ts` - Known venues and how show titles name them; add new regular venues here
- `src/lib/known-venues.ts` - `findKnownVenue()`: finds the Known venue in a show title
- `src/lib/google-drive.ts` - Google Drive API integration
- `src/lib/google-sheets.ts` - Google Sheets API integration
- `src/lib/image-optimizer.ts` - Sharp-based image optimization
- `src/lib/webhook-channels/` - Google webhook channel lifecycle: reconcile, verify, status
- `src/lib/push-receiver/` - Handles Google's push notifications: check, record, start the work, answer
- `src/lib/shows/` - Shows for the pages: queries, Mountain Time dates, start times and end times, calendar and directions links, countdown
- `src/lib/videos/` - Videos for the pages, the YouTube link reader, and the layout of the Videos sheet
- `src/components/ui/Reveal.tsx` - Scroll-in reveal; only hides content that starts below the fold, after hydration, and skips reduced motion
- `src/lib/route-access.ts` - `denyUnlessAuthorized()`: the bearer-secret check for the sync, cron, webhook admin and revalidate routes
- `src/lib/analytics.ts` - `track()`: product analytics (PostHog)
- `src/lib/report-error.ts` - `reportError()`: sends a caught error to Sentry with an `area` tag
- `src/lib/github-actions.ts` - Triggers the YouTube sync GitHub Actions workflow via `workflow_dispatch`
- `src/instrumentation.ts` / `src/instrumentation-client.ts` / `sentry.server.config.ts` / `sentry.edge.config.ts` - Sentry error monitoring init for server, edge, and browser runtimes
- `src/app/global-error.tsx` - Catches React rendering errors in the root layout and reports them to Sentry
- `db/migrations/` - PostgreSQL database schema, as migrations
- `scripts/migrate.js` - Applies new migrations, run by the Vercel production build
- `scripts/sync-drive-videos-to-youtube.js` - Uploads new Drive videos to YouTube, adds them to the Videos sheet below the Featured video (run via GitHub Actions, not Vercel)
- `scripts/get-youtube-refresh-token.js` - One-time local script to obtain the YouTube OAuth refresh token

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues (CaseyKelly/kelso-kelly-site) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root (created lazily). See `docs/agents/domain.md`.
