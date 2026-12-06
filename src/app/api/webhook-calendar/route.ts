import { NextRequest, NextResponse } from 'next/server';
import { recordWebhookActivity } from '@/lib/db';
import { reportError } from '@/lib/report-error';
import { isValidChannelToken } from '@/lib/webhook-token';
import { webhookChannels } from '@/lib/webhook-channels';
import { syncCalendarEvents } from '@/lib/sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // Allow up to 60 seconds for calendar sync to complete

/**
 * POST /api/webhook-calendar
 * Receives webhook notifications from Google Calendar when events change
 *
 * Google sends two types of notifications:
 * 1. Sync message (X-Goog-Resource-State: sync) - initial setup confirmation
 * 2. Change notification (X-Goog-Resource-State: exists/not_exists) - actual changes
 */
export async function POST(request: NextRequest) {
  try {
    const resourceState = request.headers.get('x-goog-resource-state');
    const channelId = request.headers.get('x-goog-channel-id');
    const resourceId = request.headers.get('x-goog-resource-id');

    console.log('Calendar webhook received:', {
      resourceState,
      channelId,
      resourceId,
    });

    // Sync handshake for a new channel. It arrives before the channel's row is
    // saved, so it's verified by the token we gave Google, not the DB.
    if (resourceState === 'sync') {
      if (!isValidChannelToken(channelId, request.headers.get('x-goog-channel-token'))) {
        console.warn('Calendar webhook handshake rejected: invalid channel token', { channelId });
        await recordWebhookActivity('webhook-calendar', 'rejected');
        return NextResponse.json({ error: 'Unknown channel' }, { status: 403 });
      }
      console.log('Calendar webhook sync message received');
      await recordWebhookActivity('webhook-calendar', 'handshake');
      return NextResponse.json({ received: true });
    }

    if (!(await webhookChannels.verify(request.headers, 'calendar'))) {
      console.warn('Calendar webhook rejected: unknown channel', { channelId, resourceId });
      await recordWebhookActivity('webhook-calendar', 'rejected');
      return NextResponse.json({ error: 'Unknown channel' }, { status: 403 });
    }

    await recordWebhookActivity('webhook-calendar', 'notification');

    // Actual change notification - trigger sync
    if (resourceState === 'exists' || resourceState === 'not_exists') {
      console.log('Calendar changed, triggering sync...');
      console.log('Webhook will wait for sync to complete before responding');

      try {
        // Wait for sync to complete before responding (force=true bypasses throttling)
        const syncStartTime = Date.now();
        const result = await syncCalendarEvents(true, 'webhook');
        const syncDuration = Date.now() - syncStartTime;

        console.log(`Calendar sync completed in ${syncDuration}ms:`, result);

        if (result.success) {
          return NextResponse.json({
            received: true,
            synced: true,
            result: result.message,
            details: result.details,
            duration: syncDuration,
          });
        } else {
          console.error('Calendar sync failed:', result.message);
          return NextResponse.json(
            {
              received: true,
              synced: false,
              error: result.message,
            },
            { status: 200 }
          ); // Still return 200 to prevent Google retries
        }
      } catch (error) {
        console.error('Calendar sync threw an error:', error);
        reportError(error, { area: 'webhook-calendar' });
        return NextResponse.json(
          {
            received: true,
            synced: false,
            error: `Sync failed: ${error}`,
          },
          { status: 200 }
        ); // Still return 200 to prevent Google retries
      }
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('Error processing calendar webhook:', error);
    reportError(error, { area: 'webhook-calendar' });
    // Still return 200 to acknowledge receipt
    return NextResponse.json({ received: true, error: `${error}` });
  }
}

/**
 * GET /api/webhook-calendar
 * Health check endpoint
 */
export async function GET(_request: NextRequest) {
  return NextResponse.json({
    endpoint: '/api/webhook-calendar',
    description: 'Google Calendar webhook receiver',
    status: 'active',
  });
}
