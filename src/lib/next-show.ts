import { getShowTiming, SHOW_TIME_ZONE, toDateKey, type ShowLike } from './event-links';

/** A show reduced to plain, serializable data for the client-side countdown. */
export interface CountdownShow {
  id: number;
  title: string;
  venue: string | null;
  startMs: number;
  endMs: number;
  allDay: boolean;
  /** e.g. "Sat, Dec 7" */
  dateLabel: string;
  /** e.g. "7:00 PM", or null for all-day / TBD shows */
  timeLabel: string | null;
}

export type CountdownPhase = 'upcoming' | 'today' | 'live';

export interface CountdownState {
  phase: CountdownPhase;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function denverDateKey(ms: number): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: SHOW_TIME_ZONE }).format(new Date(ms));
}

export function toCountdownShow(show: ShowLike): CountdownShow {
  const timing = getShowTiming(show);
  const dateLabel = new Date(`${toDateKey(show.date)}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return {
    id: show.id,
    title: show.title,
    venue: show.venue,
    startMs: timing.start.getTime(),
    endMs: timing.end.getTime(),
    allDay: timing.allDay,
    dateLabel,
    timeLabel: timing.allDay ? null : show.time,
  };
}

/** The first show (by start time) that hasn't finished yet. */
export function pickCurrentShow(shows: CountdownShow[], nowMs: number): CountdownShow | null {
  return [...shows].sort((a, b) => a.startMs - b.startMs).find((show) => show.endMs > nowMs) ?? null;
}

export function countdownState(show: CountdownShow, nowMs: number): CountdownState {
  const remaining = Math.max(0, show.startMs - nowMs);
  const totalSeconds = Math.floor(remaining / 1000);
  const parts = {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };

  let phase: CountdownPhase = 'upcoming';
  if (nowMs >= show.startMs) {
    phase = show.allDay ? 'today' : 'live';
  } else if (denverDateKey(nowMs) === denverDateKey(show.startMs)) {
    phase = 'today';
  }
  return { phase, ...parts };
}
