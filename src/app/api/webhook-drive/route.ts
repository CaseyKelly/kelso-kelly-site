import { pushReceiver } from '@/lib/push-receiver';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // The photo sync runs before we answer

/** POST /api/webhook-drive: Google calls this when the photos folder changes */
export async function POST(request: Request): Promise<Response> {
  return pushReceiver.receive(request, 'photos');
}
