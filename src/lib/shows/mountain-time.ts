/**
 * Shows happen in Colorado, so their dates and times are always read in
 * Mountain Time, whatever time zone Google, the server or the database uses.
 */

const TIME_ZONE = 'America/Denver';

const ALL_DAY = 'All Day';

/** When a show starts, the way the events table stores it */
export interface StoredStart {
  /** Mountain Time date, YYYY-MM-DD */
  date: string;
  /** Mountain Time clock, e.g. "7:00 PM", or "All Day" */
  time: string;
}

/** The start or end of a Google Calendar event: `dateTime` for a timed one, `date` for an all-day one */
export interface GoogleTime {
  dateTime?: string | null;
  date?: string | null;
}

export interface ShowTimes {
  /** Midnight for an all-day show */
  start: Date;
  /** Three hours after the start if we don't know the real end, or the next midnight for an all-day show */
  end: Date;
  allDay: boolean;
  /** For search engines: an exact time with its UTC offset, or only the date for an all-day show */
  isoStart: string;
  /** Null unless we know the real end */
  isoEnd: string | null;
  /** "7:00 PM", or null for an all-day show */
  startLabel: string | null;
  /** "7:00 PM – 9:00 PM", only the start if we don't know the real end, or null for an all-day show */
  timeLabel: string | null;
}

const ASSUMED_LENGTH_MS = 3 * 60 * 60 * 1000;

const pad = (n: number): string => String(n).padStart(2, '0');

/** The Mountain Time date of an instant (default: now) as YYYY-MM-DD */
export function mountainDate(at: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(at);
}

/** The Mountain Time clock at an instant, e.g. "7:00 PM" */
function mountainClock(at: Date): string {
  return at.toLocaleTimeString('en-US', { timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit' });
}

/** The instant of a timed Google Calendar start or end, or null for an all-day or unusable one */
export function googleInstant(time: GoogleTime | undefined): Date | null {
  if (!time?.dateTime) return null;
  const at = new Date(time.dateTime);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** What to store for a Google Calendar start, or null if it doesn't have a usable one */
export function toStoredStart(start: GoogleTime | undefined): StoredStart | null {
  if (start?.dateTime) {
    const at = googleInstant(start);
    return at && { date: mountainDate(at), time: mountainClock(at) };
  }
  return start?.date ? { date: start.date, time: ALL_DAY } : null;
}

/** YYYY-MM-DD for a DATE column, which the driver parses as midnight in the server's time zone */
export function storedDate(date: string | Date): string {
  if (typeof date === 'string') return date.slice(0, 10);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function nextDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

/** Null for "All Day", or anything else that isn't a clock time */
function parseClock(time: string): { hour: number; minute: number } | null {
  const match = time.trim().match(/^(\d{1,2}):(\d{2})\s*([ap])m$/i);
  if (!match) return null;
  const hour12 = Number(match[1]);
  const minute = Number(match[2]);
  if (hour12 < 1 || hour12 > 12 || minute > 59) return null;
  const pm = match[3].toLowerCase() === 'p';
  return { hour: (hour12 % 12) + (pm ? 12 : 0), minute };
}

function utcOffsetMs(utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return asUtc - Math.floor(utcMs / 60_000) * 60_000;
}

/** The instant of a Mountain Time date and clock time, in standard or daylight time */
function mountainInstant(date: string, hour = 0, minute = 0): Date {
  const [year, month, day] = date.split('-').map(Number);
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  // Two passes so a guess on the wrong side of a DST switch corrects itself.
  const guess = naive - utcOffsetMs(naive);
  return new Date(naive - utcOffsetMs(guess));
}

/** An instant in Mountain Time with its UTC offset, e.g. "2026-12-05T19:00:00-07:00" */
function mountainIso(at: Date): string {
  const offsetMs = utcOffsetMs(at.getTime());
  const local = new Date(at.getTime() + offsetMs).toISOString().slice(0, 19);
  return `${local}-${pad(-offsetMs / (60 * 60 * 1000))}:00`;
}

/** An `endsAt` that isn't after the start is ignored, like a missing one */
export function showTimes({ date, time }: StoredStart, endsAt?: Date | null): ShowTimes {
  const clock = parseClock(time);
  if (!clock) {
    return {
      start: mountainInstant(date),
      end: mountainInstant(nextDate(date)),
      allDay: true,
      isoStart: date,
      isoEnd: null,
      startLabel: null,
      timeLabel: null,
    };
  }
  const start = mountainInstant(date, clock.hour, clock.minute);
  const realEnd = endsAt && endsAt > start ? endsAt : null;
  return {
    start,
    end: realEnd ?? new Date(start.getTime() + ASSUMED_LENGTH_MS),
    allDay: false,
    isoStart: mountainIso(start),
    isoEnd: realEnd && mountainIso(realEnd),
    startLabel: time,
    timeLabel: realEnd ? `${time} – ${mountainClock(realEnd)}` : time,
  };
}
