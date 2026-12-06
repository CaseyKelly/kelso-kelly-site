import { NextRequest, NextResponse } from 'next/server';
import { webhookChannels } from '@/lib/webhook-channels';

export const dynamic = 'force-dynamic';

/**
 * POST /api/webhooks/setup
 * Reconcile webhook channels now: create any missing ones, renew any close to
 * expiry, retire stale ones. Safe to call repeatedly; it only fills gaps. The
 * 12-hourly reconcile cron does the same, so this is only needed to skip the
 * wait (e.g. right after deploying migration 003, or adding a folder env var).
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const authHeader = request.headers.get('authorization');
    const secret = process.env.WEBHOOK_SETUP_SECRET || process.env.REVALIDATE_SECRET;

    if (!secret || authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const report = await webhookChannels.reconcile();

    return NextResponse.json({
      success: report.ok,
      report,
      message: report.ok ? 'Webhook channels reconciled' : `${report.failed.length} webhook channel(s) failed`,
    });
  } catch (error) {
    console.error('Error setting up webhooks:', error);
    return NextResponse.json({ success: false, error: `${error}` }, { status: 500 });
  }
}

/**
 * GET /api/webhooks/setup
 * Get setup instructions
 */
export async function GET(_request: NextRequest): Promise<NextResponse> {
  return NextResponse.json({
    endpoint: '/api/webhooks/setup',
    method: 'POST',
    description: 'Reconcile Google webhook channels (Calendar and Drive) with the configured targets',
    authentication: 'Bearer token in Authorization header (WEBHOOK_SETUP_SECRET)',
    note: 'Safe to re-run. The reconcile cron does this every 12 hours anyway.',
  });
}
