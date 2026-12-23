import { mountainDate } from './mountain-time';
import type { Show } from './show';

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
  /** e.g. "7:00 PM", or null for all-day shows */
  startLabel: string | null;
}

export type CountdownPhase = 'upcoming' | 'today' | 'live';

export interface CountdownState {
  phase: CountdownPhase;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function toCountdownShow(show: Show): CountdownShow {
  return {
    id: show.id,
    title: show.title,
    venue: show.venue,
    startMs: show.start.getTime(),
    endMs: show.end.getTime(),
    allDay: show.allDay,
    dateLabel: show.dateLabels.short,
    startLabel: show.startLabel,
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
  } else if (mountainDate(new Date(nowMs)) === mountainDate(new Date(show.startMs))) {
    phase = 'today';
  }
  return { phase, ...parts };
}
