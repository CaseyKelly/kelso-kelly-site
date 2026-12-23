import { pushReceiver } from '@/lib/push-receiver';

export const dynamic = 'force-dynamic';
export const maxDuration = 15; // Only starts the YouTube upload workflow, which runs on GitHub

/** POST /api/webhook-drive-videos: Google calls this when the videos folder changes */
export async function POST(request: Request): Promise<Response> {
  return pushReceiver.receive(request, 'videos');
}
