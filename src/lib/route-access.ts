import { NextResponse } from 'next/server';

export type RouteSecret = 'CRON_SECRET' | 'WEBHOOK_SETUP_SECRET' | 'REVALIDATE_SECRET';

/**
 * Returns null when the request carries `Authorization: Bearer <secret>`,
 * otherwise the 401 to send back. An unset secret refuses every request.
 */
export function denyUnlessAuthorized(request: Request, secretName: RouteSecret): NextResponse | null {
  const secret = process.env[secretName];
  if (!secret) {
    console.warn(`${secretName} is not set, so ${new URL(request.url).pathname} refuses every request`);
  } else if (request.headers.get('authorization') === `Bearer ${secret}`) {
    return null;
  }
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}
