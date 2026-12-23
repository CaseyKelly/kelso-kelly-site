import { contentSync, type ContentSync, type ContentType } from '@/lib/content-sync';
import { triggerYoutubeSyncWorkflow } from '@/lib/github-actions';
import { sendWebhookAlert, type WebhookAlert } from '@/lib/notifications';
import { reportError } from '@/lib/report-error';
import { webhookChannels, type TargetName, type WebhookChannels } from '@/lib/webhook-channels';
import { isValidChannelToken } from '@/lib/webhook-token';
import { listActivity, recordActivity } from './store';
import type { DbWebhookActivity, WebhookActivityKind, WebhookEndpoint } from './types';

export type * from './types';

export interface PushReceiver {
  /**
   * Handle one message Google sent to a Watch target's endpoint, and return the
   * answer to give it. Never rejects.
   *
   * The endpoints are public, so a message that isn't from one of our Channels
   * gets a 403 and starts nothing. Every verified push notification starts the
   * target's work, whatever kind of change it reports. The answer is a 200 even
   * if that work fails, because the crons are the fallback and a retry would
   * repeat the failure. A 503, which makes Google retry, means we failed before
   * the work started.
   */
  receive(request: Request, target: TargetName): Promise<Response>;
  /** When each endpoint last heard from Google, and how often */
  activity(): Promise<DbWebhookActivity[]>;
}

interface Deps {
  channels?: Pick<WebhookChannels, 'verify'>;
  contentSync?: ContentSync;
  startYoutubeUpload?: () => Promise<void>;
  /** Must not reject */
  sendAlert?: (alert: WebhookAlert) => Promise<void>;
}

/** Why the work a push notification started didn't succeed */
interface WorkFailure {
  error: string;
  details?: unknown;
}

/** What a push notification for one Watch target sets off */
interface TargetWork {
  endpoint: WebhookEndpoint;
  /** As the failure email puts it: "... but <description> failed" */
  description: string;
  /** Returns a failure it has already reported to Sentry, or throws one it hasn't */
  start(): Promise<WorkFailure | null>;
}

export function createPushReceiver(deps: Deps = {}): PushReceiver {
  const channels = deps.channels ?? webhookChannels;
  const sync = deps.contentSync ?? contentSync;
  const startYoutubeUpload = deps.startYoutubeUpload ?? triggerYoutubeSyncWorkflow;
  const sendAlert = deps.sendAlert ?? sendWebhookAlert;

  async function runSync(type: ContentType): Promise<WorkFailure | null> {
    const result = await sync.run(type, { trigger: 'webhook' });
    return result.success ? null : { error: result.message, details: result.details };
  }

  const targetWork: Record<TargetName, TargetWork> = {
    calendar: { endpoint: 'webhook-calendar', description: 'syncing shows', start: () => runSync('shows') },
    photos: { endpoint: 'webhook-drive', description: 'syncing photos', start: () => runSync('photos') },
    videos: {
      endpoint: 'webhook-drive-videos',
      description: 'starting the YouTube upload',
      async start() {
        await startYoutubeUpload();
        return null;
      },
    },
  };

  async function identify(headers: Headers, target: TargetName): Promise<WebhookActivityKind> {
    // Google sends the handshake while watch() is still running, before the
    // Channel is stored, so only its token can be checked (see webhook-token.ts)
    if (headers.get('x-goog-resource-state') === 'sync') {
      const valid = isValidChannelToken(headers.get('x-goog-channel-id'), headers.get('x-goog-channel-token'));
      return valid ? 'handshake' : 'rejected';
    }
    return (await channels.verify(headers, target)) ? 'notification' : 'rejected';
  }

  async function startWork({ endpoint, description, start }: TargetWork): Promise<void> {
    let failure: WorkFailure | null;
    try {
      failure = await start();
    } catch (error) {
      reportError(error, { area: endpoint });
      failure = { error: String(error) };
    }
    if (!failure) return;

    console.error(`${endpoint}: ${description} failed:`, failure.error);
    await sendAlert({
      type: 'push_failed',
      message: `Google reported a change, but ${description} failed`,
      details: failure,
    });
  }

  return {
    async receive(request, target) {
      const work = targetWork[target];
      const { endpoint } = work;
      const message = {
        resourceState: request.headers.get('x-goog-resource-state'),
        channelId: request.headers.get('x-goog-channel-id'),
        resourceId: request.headers.get('x-goog-resource-id'),
      };

      let kind: WebhookActivityKind;
      try {
        kind = await identify(request.headers, target);
      } catch (error) {
        console.error(`${endpoint} could not check a message:`, error);
        reportError(error, { area: endpoint });
        return Response.json({ error: 'Try again later' }, { status: 503 });
      }
      await recordActivity(endpoint, kind);

      if (kind === 'rejected') {
        console.warn(`${endpoint} rejected a message that is not from one of our channels`, message);
        return Response.json({ error: 'Unknown channel' }, { status: 403 });
      }

      console.log(`${endpoint} received a ${kind}`, message);
      if (kind === 'notification') await startWork(work);
      return Response.json({ received: true });
    },

    activity: listActivity,
  };
}

export const pushReceiver = createPushReceiver();
