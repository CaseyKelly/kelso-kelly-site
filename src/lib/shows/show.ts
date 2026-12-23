import type { DbEvent } from '@/lib/db';
import { showTimes, storedDate, type ShowTimes } from './mountain-time';

/** A show with its dates and times worked out, ready to display */
export interface Show extends ShowTimes {
  id: number;
  googleEventId: string;
  title: string;
  venue: string | null;
  address: string | null;
  description: string | null;
  ticketUrl: string | null;
  updatedAt: Date;
  /** Mountain Time date, YYYY-MM-DD */
  date: string;
  dateLabels: {
    /** "DEC" */
    month: string;
    /** "5" */
    day: string;
    /** "Sat, Dec 5" */
    short: string;
    /** "Saturday, December 5, 2026" */
    long: string;
  };
  /** "7:00 PM", or null for an all-day show */
  timeLabel: string | null;
}

function dateLabels(date: string): Show['dateLabels'] {
  const format = (options: Intl.DateTimeFormatOptions): string =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
  return {
    month: format({ month: 'short' }).toUpperCase(),
    day: format({ day: 'numeric' }),
    short: format({ weekday: 'short', month: 'short', day: 'numeric' }),
    long: format({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
  };
}

export function toShow(row: DbEvent): Show {
  const date = storedDate(row.date);
  const times = showTimes({ date, time: row.time });
  return {
    id: row.id,
    googleEventId: row.google_event_id,
    title: row.title,
    venue: row.venue,
    address: row.address,
    description: row.description,
    ticketUrl: row.ticket_url,
    updatedAt: row.updated_at,
    date,
    dateLabels: dateLabels(date),
    timeLabel: times.allDay ? null : row.time,
    ...times,
  };
}
