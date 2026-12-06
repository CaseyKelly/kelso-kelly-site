import { NextRequest, NextResponse } from 'next/server';
import { getWebhookActivity } from '@/lib/db';
import { webhookChannels } from '@/lib/webhook-channels';

export const dynamic = 'force-dynamic';

/**
 * GET /api/webhooks/status
 * Health of every webhook channel, judged by the same rules the reconcile cron
 * acts on, plus per-endpoint activity (last handshake / notification /
 * rejection) so you can tell whether Google is actually delivering to each
 * receiver. Requires WEBHOOK_SETUP_SECRET.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authHeader = request.headers.get('authorization');
  const expectedAuth = `Bearer ${process.env.WEBHOOK_SETUP_SECRET}`;

  if (!process.env.WEBHOOK_SETUP_SECRET || authHeader !== expectedAuth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const now = Date.now();
    const [{ channels, missingTargets, duplicatedTargets }, activity] = await Promise.all([
      webhookChannels.status(),
      getWebhookActivity(),
    ]);

    const webhooks = channels.map((channel) => ({
      channel_id: channel.channelId,
      resource_type: channel.kind,
      resource_id: channel.resourceId,
      resource_key: channel.resourceKey,
      endpoint: channel.endpoint,
      target: channel.target,
      expiration: channel.expiration,
      expires_at: new Date(channel.expiration).toISOString(),
      time_until_expiration: formatTimeUntil(channel.expiration - now),
      status: channel.health,
      needs_renewal: channel.health !== 'active' || channel.target === null,
    }));

    const hasDuplicates = Object.keys(duplicatedTargets).length > 0;

    return NextResponse.json({
      webhooks,
      activity,
      summary: {
        total: webhooks.length,
        active: webhooks.filter((w) => w.status === 'active').length,
        expiring_soon: webhooks.filter((w) => w.status === 'expiring_soon').length,
        expired: webhooks.filter((w) => w.status === 'expired').length,
        has_duplicates: hasDuplicates,
        duplicates_by_target: hasDuplicates ? duplicatedTargets : null,
        missing_targets: missingTargets,
      },
      timestamp: new Date(now).toISOString(),
    });
  } catch (error) {
    console.error('Error getting webhook status:', error);
    return NextResponse.json({ error: `Failed to get webhook status: ${error}` }, { status: 500 });
  }
}

/**
 * Format milliseconds to human-readable time
 */
function formatTimeUntil(ms: number): string {
  if (ms <= 0) return 'expired';

  const hours = Math.floor(ms / (1000 * 60 * 60));
  const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));

  if (hours > 24) {
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    return `${days}d ${remainingHours}h`;
  }

  return `${hours}h ${minutes}m`;
}
