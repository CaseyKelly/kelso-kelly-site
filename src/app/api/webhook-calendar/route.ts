import { pushReceiver } from '@/lib/push-receiver';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // The show sync runs before we answer

/** POST /api/webhook-calendar: Google calls this when the show calendar changes */
export async function POST(request: Request): Promise<Response> {
  return pushReceiver.receive(request, 'calendar');
}
