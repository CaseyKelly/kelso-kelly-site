/** "Add to calendar" and "get directions" links for a show */

import { siteConfig } from '@/data/site-config';
import { nextDate } from './mountain-time';
import type { Show } from './show';

/** Where to send someone for directions: the street address, else the venue name. */
function showLocation(show: Pick<Show, 'venue' | 'address'>): string | null {
  return show.address?.trim() || show.venue?.trim() || null;
}

export function directionsUrl(show: Pick<Show, 'venue' | 'address'>): string | null {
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

function compactDate(date: string): string {
  return date.replace(/-/g, '');
}

function calendarDates(show: Show): { start: string; end: string } {
  if (show.allDay) return { start: compactDate(show.date), end: compactDate(nextDate(show.date)) };
  return { start: compactUtc(show.start), end: compactUtc(show.end) };
}

function calendarDetails(show: Show): string {
  return [show.description, show.ticketUrl && `Tickets: ${show.ticketUrl}`, `${siteConfig.url}/schedule`]
    .filter(Boolean)
    .join('\n\n');
}

export function googleCalendarUrl(show: Show): string {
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

export function icsUrl(show: Pick<Show, 'id'>): string {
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

export function buildIcs(show: Show): string {
  const { start, end } = calendarDates(show);
  const location = showLocation(show);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kelso Kelly Music//Shows//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${show.googleEventId}@kelsokellymusic.com`,
    `DTSTAMP:${compactUtc(show.updatedAt)}`,
    show.allDay ? `DTSTART;VALUE=DATE:${start}` : `DTSTART:${start}`,
    show.allDay ? `DTEND;VALUE=DATE:${end}` : `DTEND:${end}`,
    `SUMMARY:${escapeIcsText(show.title)}`,
    ...(location ? [`LOCATION:${escapeIcsText(location)}`] : []),
    `DESCRIPTION:${escapeIcsText(calendarDetails(show))}`,
    `URL:${show.ticketUrl ?? `${siteConfig.url}/schedule`}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

/** A filesystem-friendly name for the downloaded .ics file. */
export function icsFilename(show: Pick<Show, 'title' | 'date'>): string {
  const slug = show.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'kelso-kelly-show'}-${show.date}.ics`;
}
