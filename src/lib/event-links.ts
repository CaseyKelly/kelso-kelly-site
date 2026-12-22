/**
 * Helpers that turn a show from the `events` table into the moment it starts
 * and into "add to calendar" / "get directions" links.
 *
 * Calendar events store a calendar date plus a Mountain Time clock string
 * ("7:00 PM", "All Day", "TBD"; see formatTime in google-calendar.ts), so the
 * real start instant is rebuilt here in America/Denver.
 */

export const SHOW_TIME_ZONE = 'America/Denver';

/** How long a show is assumed to run when the calendar gives no end time. */
export const SHOW_DURATION_MS = 3 * 60 * 60 * 1000;

const SITE_URL = 'https://www.kelsokellymusic.com';

export interface ShowLike {
  id: number;
  google_event_id: string;
  title: string;
  date: string | Date;
  time: string;
  venue: string | null;
  address: string | null;
  description: string | null;
  ticket_url: string | null;
}

export interface ShowTiming {
  /** Start of the show (midnight Mountain Time for all-day or TBD shows). */
  start: Date;
  /** End of the show (start + SHOW_DURATION_MS, or the next midnight for all-day shows). */
  end: Date;
  allDay: boolean;
}

/** Calendar date of a show as YYYY-MM-DD, whether the driver returned a string or a Date. */
export function toDateKey(date: string | Date): string {
  if (typeof date === 'string') {
    const match = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[1]}-${match[2]}-${match[3]}`;
    date = new Date(date);
  }
  // node-postgres parses DATE columns as local midnight, so read local fields.
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The Mountain Time calendar date of an instant (default: now) as YYYY-MM-DD. */
export function mountainDateKey(at: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: SHOW_TIME_ZONE }).format(at);
}

/** Parses "7:00 PM", "7 PM" or "7:30pm" into 24-hour clock parts; null for "All Day", "TBD", etc. */
export function parseShowTime(time: string): { hour: number; minute: number } | null {
  const match = time.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i);
  if (!match) return null;
  const hour12 = Number(match[1]);
  const minute = Number(match[2] ?? '0');
  if (hour12 < 1 || hour12 > 12 || minute > 59) return null;
  const pm = match[3].toLowerCase() === 'p';
  return { hour: (hour12 % 12) + (pm ? 12 : 0), minute };
}

function timeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** The UTC instant of a wall-clock time in Mountain Time (handles MST/MDT). */
export function mountainTimeToUtc(dateKey: string, hour = 0, minute = 0): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  // Two passes so a guess on the wrong side of a DST switch corrects itself.
  let utc = naive - timeZoneOffsetMs(naive, SHOW_TIME_ZONE);
  utc = naive - timeZoneOffsetMs(utc, SHOW_TIME_ZONE);
  return new Date(utc);
}

function nextDateKey(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

export function getShowTiming(show: Pick<ShowLike, 'date' | 'time'>): ShowTiming {
  const dateKey = toDateKey(show.date);
  const clock = parseShowTime(show.time);
  if (!clock) {
    return {
      start: mountainTimeToUtc(dateKey),
      end: mountainTimeToUtc(nextDateKey(dateKey)),
      allDay: true,
    };
  }
  const start = mountainTimeToUtc(dateKey, clock.hour, clock.minute);
  return { start, end: new Date(start.getTime() + SHOW_DURATION_MS), allDay: false };
}

/** Where to send someone for directions: the street address, else the venue name. */
export function showLocation(show: Pick<ShowLike, 'venue' | 'address'>): string | null {
  return show.address?.trim() || show.venue?.trim() || null;
}

export function directionsUrl(show: Pick<ShowLike, 'venue' | 'address'>): string | null {
  const destination = showLocation(show);
  if (!destination) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

function compactUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

function compactDate(dateKey: string): string {
  return dateKey.replace(/-/g, '');
}

function calendarDates(show: ShowLike): { start: string; end: string; allDay: boolean } {
  const timing = getShowTiming(show);
  if (timing.allDay) {
    const dateKey = toDateKey(show.date);
    return { start: compactDate(dateKey), end: compactDate(nextDateKey(dateKey)), allDay: true };
  }
  return { start: compactUtc(timing.start), end: compactUtc(timing.end), allDay: false };
}

function calendarDetails(show: ShowLike): string {
  return [show.description, show.ticket_url && `Tickets: ${show.ticket_url}`, `${SITE_URL}/schedule`]
    .filter(Boolean)
    .join('\n\n');
}

export function googleCalendarUrl(show: ShowLike): string {
  const { start, end } = calendarDates(show);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: show.title,
    dates: `${start}/${end}`,
    details: calendarDetails(show),
  });
  const location = showLocation(show);
  if (location) params.set('location', location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function icsUrl(show: Pick<ShowLike, 'id'>): string {
  return `/api/events/${show.id}/ics`;
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds a content line at 75 octets as RFC 5545 requires, without splitting a UTF-8 character. */
function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    const limit = chunks.length === 0 ? 75 : 74; // continuation lines start with a space
    if (currentBytes + bytes > limit) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }
    current += char;
    currentBytes += bytes;
  }
  chunks.push(current);
  return chunks.join('\r\n ');
}

export function buildIcs(show: ShowLike, now: Date = new Date()): string {
  const { start, end, allDay } = calendarDates(show);
  const location = showLocation(show);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kelso Kelly Music//Shows//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${show.google_event_id}@kelsokellymusic.com`,
    `DTSTAMP:${compactUtc(now)}`,
    allDay ? `DTSTART;VALUE=DATE:${start}` : `DTSTART:${start}`,
    allDay ? `DTEND;VALUE=DATE:${end}` : `DTEND:${end}`,
    `SUMMARY:${escapeIcsText(show.title)}`,
    ...(location ? [`LOCATION:${escapeIcsText(location)}`] : []),
    `DESCRIPTION:${escapeIcsText(calendarDetails(show))}`,
    `URL:${show.ticket_url ?? `${SITE_URL}/schedule`}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

/** A filesystem-friendly name for the downloaded .ics file. */
export function icsFilename(show: Pick<ShowLike, 'title' | 'date'>): string {
  const slug = show.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'kelso-kelly-show'}-${toDateKey(show.date)}.ics`;
}
