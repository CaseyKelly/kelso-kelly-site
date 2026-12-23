// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { NextShowCountdown } from './NextShowCountdown';
import { toCountdownShow } from '@/lib/next-show';

const show = (id: number, date: string, title = `Show ${id}`) =>
  toCountdownShow({
    id,
    google_event_id: `g${id}`,
    title,
    date,
    time: '7:00 PM',
    venue: 'The Whiskey Barrel',
    address: null,
    description: null,
    ticket_url: null,
  });

afterEach(() => {
  vi.useRealTimers();
});

describe('NextShowCountdown', () => {
  it('ticks down to the next show and links to it on the schedule', () => {
    vi.useFakeTimers({ now: new Date('2026-12-02T23:58:55Z') });
    render(<NextShowCountdown shows={[show(1, '2026-12-05', 'Live at The Whiskey Barrel')]} />);

    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/schedule#show-1');
    expect(link).toHaveTextContent('Live at The Whiskey Barrel');
    expect(link).toHaveTextContent('Sat, Dec 5 · 7:00 PM · The Whiskey Barrel');
    expect(link).toHaveTextContent('Next show in 3d 02h 01m Live at');

    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(link).toHaveTextContent('Next show in 3d 02h 00m Live at');
  });

  it('says "Tonight" on the day and "On stage now" during the show', () => {
    vi.useFakeTimers({ now: new Date('2026-12-05T23:00:00Z') }); // 4 PM MST
    render(<NextShowCountdown shows={[show(1, '2026-12-05')]} />);
    expect(screen.getByRole('link')).toHaveTextContent('Tonight · starts in 3h 00m 00s');

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('link')).toHaveTextContent('Tonight · starts in 2h 59m 59s');

    act(() => {
      vi.advanceTimersByTime(4 * 60 * 60 * 1000);
    });
    expect(screen.getByRole('link')).toHaveTextContent('On stage now');
  });

  it('moves on to the following show once one has finished', () => {
    vi.useFakeTimers({ now: new Date('2026-12-06T06:00:00Z') }); // after the Dec 5 show ended
    render(<NextShowCountdown shows={[show(1, '2026-12-05'), show(2, '2026-12-12')]} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/schedule#show-2');
  });

  it('renders nothing when there are no shows left', () => {
    vi.useFakeTimers({ now: new Date('2027-01-01T00:00:00Z') });
    const { container } = render(<NextShowCountdown shows={[show(1, '2026-12-05')]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
