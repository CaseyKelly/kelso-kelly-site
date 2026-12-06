import { NextRequest, NextResponse } from 'next/server';
import { cleanupOldSyncLogs } from '@/lib/db';
import { CRON_MONITORS, withCronMonitor } from '@/lib/cron-monitor';
import { reportError } from '@/lib/report-error';

export const dynamic = 'force-dynamic';

const DAYS_TO_KEEP = 30;

/**
 * GET /api/cron/cleanup-sync-logs
 * Daily: delete sync_log rows older than 30 days
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authHeader = request.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return withCronMonitor(request, CRON_MONITORS['/api/cron/cleanup-sync-logs'], runCleanupJob);
}

async function runCleanupJob(): Promise<NextResponse> {
  try {
    const deleted = await cleanupOldSyncLogs(DAYS_TO_KEEP);
    console.log(`Cleaned up ${deleted} sync logs older than ${DAYS_TO_KEEP} days`);
    return NextResponse.json({ success: true, syncLogsDeleted: deleted });
  } catch (error) {
    console.error('Sync log cleanup failed:', error);
    reportError(error, { area: 'cleanup-sync-logs' });
    return NextResponse.json({ success: false, error: String(error) }, { status: 500 });
  }
}
