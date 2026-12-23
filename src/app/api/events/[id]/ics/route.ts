import { NextRequest, NextResponse } from 'next/server';
import { buildIcs, getShow, icsFilename } from '@/lib/shows';

/**
 * GET /api/events/:id/ics
 * Downloads one show as an iCalendar file for Apple Calendar, Outlook, etc.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ error: 'Invalid show id' }, { status: 400 });
  }

  try {
    const show = await getShow(Number(id));
    if (!show) {
      return NextResponse.json({ error: 'Show not found' }, { status: 404 });
    }

    return new Response(buildIcs(show), {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${icsFilename(show)}"`,
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch (error) {
    console.error('Error building calendar file:', error);
    return NextResponse.json({ error: 'Could not load show' }, { status: 500 });
  }
}
