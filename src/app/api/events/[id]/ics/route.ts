import { NextRequest, NextResponse } from 'next/server';
import { getEventById } from '@/lib/db';
import { buildIcs, icsFilename } from '@/lib/event-links';

/**
 * GET /api/events/:id/ics
 * Downloads one show as an iCalendar file for Apple Calendar, Outlook, etc.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ error: 'Invalid event id' }, { status: 400 });
  }

  try {
    const event = await getEventById(Number(id));
    if (!event) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }

    return new Response(buildIcs(event, new Date(event.updated_at ?? Date.now())), {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${icsFilename(event)}"`,
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch (error) {
    console.error('Error building calendar file:', error);
    return NextResponse.json({ error: 'Could not load event' }, { status: 500 });
  }
}
