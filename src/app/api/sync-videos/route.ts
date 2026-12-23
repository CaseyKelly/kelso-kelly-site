import { NextRequest, NextResponse } from 'next/server';
import { contentSync } from '@/lib/content-sync';
import { CRON_MONITORS, syncTriggerFor, withCronMonitor } from '@/lib/cron-monitor';
import { denyUnlessAuthorized } from '@/lib/route-access';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // 60 seconds max execution time

/**
 * POST /api/sync-videos
 * Manually trigger a video sync from Google Sheets
 * Requires the CRON_SECRET bearer token
 * ?release-held-removals=true also applies removals the Removal guard is holding
 */
export async function POST(request: NextRequest) {
  const denied = denyUnlessAuthorized(request, 'CRON_SECRET');
  if (denied) return denied;

  const result = await contentSync.run('videos', {
    trigger: 'manual',
    releaseHeldRemovals: request.nextUrl.searchParams.get('release-held-removals') === 'true',
  });
  return NextResponse.json(result, { status: result.success ? 200 : 500 });
}

/**
 * GET /api/sync-videos
 * Trigger video sync via cron or manual request
 */
export async function GET(request: NextRequest) {
  // Before, and outside, the cron monitor
  const denied = denyUnlessAuthorized(request, 'CRON_SECRET');
  if (denied) return denied;

  return withCronMonitor(request, CRON_MONITORS['/api/sync-videos'], async () => {
    const result = await contentSync.run('videos', { trigger: syncTriggerFor(request) });
    return NextResponse.json(result, { status: result.success ? 200 : 500 });
  });
}
