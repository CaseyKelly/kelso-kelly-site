import { NextRequest, NextResponse } from 'next/server';
import { contentSync } from '@/lib/content-sync';
import { CRON_MONITORS, syncTriggerFor, withCronMonitor } from '@/lib/cron-monitor';

export const dynamic = 'force-dynamic';
export const maxDuration = 300; // 5 minutes max execution time (photos can take longer)

// Stop starting new photos in time to finish within maxDuration; the next run takes the rest
const BUDGET_MS = 270 * 1000;

/**
 * POST /api/sync-photos
 * Manually trigger a photo sync from Google Drive
 * Requires the CRON_SECRET bearer token when CRON_SECRET is configured
 * ?release-held-removals=true also applies removals the Removal guard is holding
 */
export async function POST(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const result = await contentSync.run('photos', {
    trigger: 'manual',
    budgetMs: BUDGET_MS,
    releaseHeldRemovals: request.nextUrl.searchParams.get('release-held-removals') === 'true',
  });
  return NextResponse.json(result, { status: result.success ? 200 : 500 });
}

/**
 * GET /api/sync-photos
 * Trigger photo sync via cron or manual request
 */
export async function GET(request: NextRequest) {
  // Verify cron secret if configured (before, and outside, the cron monitor)
  const authHeader = request.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return withCronMonitor(request, CRON_MONITORS['/api/sync-photos'], async () => {
    const result = await contentSync.run('photos', { trigger: syncTriggerFor(request), budgetMs: BUDGET_MS });
    return NextResponse.json(result, { status: result.success ? 200 : 500 });
  });
}
