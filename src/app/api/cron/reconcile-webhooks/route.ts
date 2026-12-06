import { NextRequest, NextResponse } from 'next/server';
import { webhookChannels, type ReconcileReport } from '@/lib/webhook-channels';
import { sendWebhookAlert } from '@/lib/notifications';
import { CRON_MONITORS, withCronMonitor } from '@/lib/cron-monitor';
import { reportError } from '@/lib/report-error';

export const dynamic = 'force-dynamic';

/**
 * GET /api/cron/reconcile-webhooks
 * Every 12 hours: renew channels close to expiry, create any missing ones, and
 * retire duplicates and stale channels (see webhookChannels.reconcile).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authHeader = request.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return withCronMonitor(request, CRON_MONITORS['/api/cron/reconcile-webhooks'], runReconcileJob);
}

function summarize(report: ReconcileReport): string {
  return (
    `Webhook channels: ${report.renewed.length} renewed, ${report.created.length} created, ` +
    `${report.retired.length} retired, ${report.failed.length} failed`
  );
}

async function runReconcileJob(): Promise<NextResponse> {
  try {
    const report = await webhookChannels.reconcile();
    const message = summarize(report);
    console.log(message, report);

    if (report.failed.length > 0) {
      // The report carries reasons, not the original errors, so each one becomes
      // its own Sentry issue tagged with the target it failed for
      for (const failure of report.failed) {
        reportError(new Error(`Webhook reconcile failed: ${failure.reason}`), {
          area: 'reconcile-webhooks',
          tags: failure.target ? { target: failure.target } : undefined,
          extra: { channelId: failure.channelId },
        });
      }
      await sendWebhookAlert({
        type: 'renewal_failed',
        message: `Webhook reconcile: ${report.failed.length} failure(s)`,
        details: report,
      });
    }

    const duplicates = report.retired.filter((r) => r.reason === 'duplicate');
    if (duplicates.length > 0) {
      await sendWebhookAlert({
        type: 'duplicate_detected',
        message: `Retired ${duplicates.length} duplicate webhook channel(s)`,
        details: { channels: duplicates },
      });
    }

    return NextResponse.json({ success: report.ok, message, report });
  } catch (error) {
    console.error('Webhook reconcile failed:', error);
    reportError(error, { area: 'reconcile-webhooks' });
    await sendWebhookAlert({
      type: 'renewal_failed',
      message: 'Webhook reconcile cron failed',
      details: { error: String(error) },
    });
    return NextResponse.json({ success: false, error: String(error) }, { status: 500 });
  }
}
