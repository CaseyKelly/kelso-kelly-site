import { NextRequest, NextResponse } from 'next/server';
import { recordWebhookActivity } from '@/lib/db';
import { reportError } from '@/lib/report-error';
import { isValidChannelToken } from '@/lib/webhook-token';
import { webhookChannels } from '@/lib/webhook-channels';
import { syncPhotos } from '@/lib/sync';
import { sendWebhookAlert } from '@/lib/notifications';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // Allow up to 60 seconds for photo sync to complete

/**
 * POST /api/webhook-drive
 * Receives webhook notifications from Google Drive when folder contents change
 *
 * Google sends notifications for file changes in the watched folder
 */
export async function POST(request: NextRequest) {
  try {
    const resourceState = request.headers.get('x-goog-resource-state');
    const channelId = request.headers.get('x-goog-channel-id');
    const resourceId = request.headers.get('x-goog-resource-id');
    const changedField = request.headers.get('x-goog-changed');

    console.log('Drive webhook received:', {
      resourceState,
      channelId,
      resourceId,
      changedField,
    });

    // Sync handshake for a new channel. It arrives before the channel's row is
    // saved, so it's verified by the token we gave Google, not the DB.
    if (resourceState === 'sync') {
      if (!isValidChannelToken(channelId, request.headers.get('x-goog-channel-token'))) {
        console.warn('Drive webhook handshake rejected: invalid channel token', { channelId });
        await recordWebhookActivity('webhook-drive', 'rejected');
        return NextResponse.json({ error: 'Unknown channel' }, { status: 403 });
      }
      console.log('Drive webhook sync message received');
      await recordWebhookActivity('webhook-drive', 'handshake');
      return NextResponse.json({ received: true });
    }

    if (!(await webhookChannels.verify(request.headers, 'photos'))) {
      console.warn('Drive webhook rejected: unknown channel', { channelId, resourceId });
      await recordWebhookActivity('webhook-drive', 'rejected');
      return NextResponse.json({ error: 'Unknown channel' }, { status: 403 });
    }

    await recordWebhookActivity('webhook-drive', 'notification');

    // Change notification - trigger photo sync. Trashing a photo arrives as
    // 'trash' (not 'update'), so it must be included or deletions only reach
    // the site at the next cron run.
    const syncStates = ['change', 'update', 'exists', 'add', 'remove', 'trash', 'untrash'];
    if (resourceState && syncStates.includes(resourceState)) {
      console.log('Drive folder changed, triggering photo sync...');
      console.log('Webhook will wait for sync to complete before responding');

      try {
        // Wait for sync to complete before responding (force=true bypasses throttling)
        const syncStartTime = Date.now();
        const result = await syncPhotos(true, 'webhook');
        const syncDuration = Date.now() - syncStartTime;

        console.log(`Photo sync completed in ${syncDuration}ms:`, result);

        if (result.success) {
          return NextResponse.json({
            received: true,
            synced: true,
            result: result.message,
            details: result.details,
            duration: syncDuration,
          });
        } else {
          console.error('Photo sync failed:', result.message);

          // Send email alert about sync failure
          await sendWebhookAlert({
            type: 'renewal_failed',
            message: 'Drive webhook triggered but photo sync failed',
            details: {
              error: result.message,
              details: result.details,
              duration: syncDuration,
            },
          });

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
        console.error('Photo sync threw an error:', error);
        reportError(error, { area: 'webhook-drive' });

        // Send email alert about sync error
        await sendWebhookAlert({
          type: 'renewal_failed',
          message: 'Drive webhook triggered but photo sync threw an error',
          details: { error: String(error) },
        });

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
    console.error('Error processing drive webhook:', error);
    reportError(error, { area: 'webhook-drive' });
    // Still return 200 to acknowledge receipt
    return NextResponse.json({ received: true, error: `${error}` });
  }
}

/**
 * GET /api/webhook-drive
 * Health check endpoint
 */
export async function GET(_request: NextRequest) {
  return NextResponse.json({
    endpoint: '/api/webhook-drive',
    description: 'Google Drive webhook receiver',
    status: 'active',
  });
}
