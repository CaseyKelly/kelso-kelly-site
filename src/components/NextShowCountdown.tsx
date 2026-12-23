'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Equalizer } from '@/components/ui/Equalizer';
import { countdownState, pickCurrentShow, type CountdownShow, type CountdownState } from '@/lib/shows/countdown';

// One shared one-second clock. The server snapshot is null so the first client
// render matches the server HTML, and the ticking numbers appear after hydration.
let now = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

function getSnapshot(): number | null {
  return now || null;
}

function getServerSnapshot(): number | null {
  return null;
}

const pad = (n: number): string => String(n).padStart(2, '0');

function Ticker({ state }: { state: CountdownState }): React.JSX.Element {
  const units: [number, string][] = [
    [state.days, 'd'],
    [state.hours, 'h'],
    [state.minutes, 'm'],
    [state.seconds, 's'],
  ];
  // Seconds only matter once the show is less than a day away.
  const visible = state.days > 0 ? units.slice(0, 3) : units.slice(1);
  return (
    <span className="font-mono tabular-nums">
      {visible.map(([value, unit], i) => (
        <span key={unit}>
          {i > 0 && ' '}
          {i === 0 ? value : pad(value)}
          <span className="text-base text-amber-500/80">{unit}</span>
        </span>
      ))}
    </span>
  );
}

/** The small label above the clock, e.g. "Next show in" or "On stage now". */
function label(state: CountdownState | null): string {
  if (!state) return 'Next show';
  if (state.phase === 'live') return 'On stage now';
  if (state.phase === 'today') {
    return state.days + state.hours + state.minutes + state.seconds === 0 ? 'Today' : 'Tonight · starts in';
  }
  return 'Next show in';
}

export function NextShowCountdown({ shows }: { shows: CountdownShow[] }): React.JSX.Element | null {
  const nowMs = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  // Before hydration, assume the first show is still current (the server list
  // only contains today's and future shows).
  const show = nowMs === null ? (shows[0] ?? null) : pickCurrentShow(shows, nowMs);
  if (!show) return null;
  const state = nowMs === null ? null : countdownState(show, nowMs);
  const heading = label(state);
  const showClock = state !== null && heading.endsWith(' in');

  return (
    <Link
      href={`/schedule#show-${show.id}`}
      className="group inline-flex max-w-full items-center gap-4 rounded-xl border border-amber-500/30 bg-black/45 px-4 py-3 backdrop-blur-md transition-colors hover:border-amber-400/60 hover:bg-black/60"
    >
      <Equalizer className="h-8 shrink-0" bars={5} />
      <span className="min-w-0">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-400">{heading}</span>{' '}
        {/* Before hydration, hold the clock's line so the card doesn't jump when it appears. */}
        {(showClock || state === null) && (
          <span className="block min-h-7 whitespace-nowrap text-xl font-semibold text-white">
            {showClock && <Ticker state={state} />}
          </span>
        )}{' '}
        <span className="mt-0.5 block truncate text-sm text-white">{show.title}</span>{' '}
        <span className="block truncate text-sm text-zinc-300">
          {show.dateLabel}
          {show.startLabel && ` · ${show.startLabel}`}
          {show.venue && show.venue !== show.title && (
            <>
              <span className="text-zinc-500"> · </span>
              {show.venue}
            </>
          )}
        </span>
      </span>
    </Link>
  );
}
