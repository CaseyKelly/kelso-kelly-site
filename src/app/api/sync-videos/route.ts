import { NextRequest, NextResponse } from 'next/server';
import { syncVideos } from '@/lib/sync';
import { CRON_MONITORS, syncTriggerFor, withCronMonitor } from '@/lib/cron-monitor';
import type { SyncTrigger } from '@/lib/db';
import { reportError } from '@/lib/report-error';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // 60 seconds max execution time

/**
 * POST /api/sync-videos
 * Manually trigger a video sync from Google Sheets
 * Requires the CRON_SECRET bearer token when CRON_SECRET is configured
 */
export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check for force parameter in query string
    const { searchParams } = new URL(request.url);
    const force = searchParams.get('force') === 'true';

    console.log('Manual video sync triggered', force ? '(forced)' : '');

    const result = await syncVideos({ force });

    return NextResponse.json(result, {
      status: result.success ? 200 : 500,
    });
  } catch (error) {
    console.error('Error in sync-videos API:', error);
    reportError(error, { area: 'sync-videos' });
    return NextResponse.json({ success: false, message: `${error}` }, { status: 500 });
  }
}

/**
 * GET /api/sync-videos
 * Trigger video sync via cron or manual request
 */
export async function GET(request: NextRequest) {
  // Verify cron secret if configured (before, and outside, the cron monitor)
  const authHeader = request.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return withCronMonitor(request, CRON_MONITORS['/api/sync-videos'], () => runVideoSyncJob(syncTriggerFor(request)));
}

async function runVideoSyncJob(trigger: SyncTrigger): Promise<NextResponse> {
  try {
    console.log('Video sync triggered via GET (cron or manual)');

    const result = await syncVideos({ trigger });

    return NextResponse.json(result, {
      status: result.success ? 200 : 500,
    });
  } catch (error) {
    console.error('Error in sync-videos GET:', error);
    reportError(error, { area: 'sync-videos' });
    return NextResponse.json({ success: false, message: `${error}` }, { status: 500 });
  }
}
