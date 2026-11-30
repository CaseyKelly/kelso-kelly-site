// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EventActions } from './EventActions';
import type { ShowLike } from '@/lib/event-links';

const event: ShowLike = {
  id: 3,
  google_event_id: 'g3',
  title: 'Live at The Whiskey Barrel',
  date: '2026-12-05',
  time: '7:00 PM',
  venue: 'The Whiskey Barrel',
  address: '123 Main St, Fort Collins, CO',
  description: null,
  ticket_url: null,
};

describe('EventActions', () => {
  it('offers Google Calendar, an .ics download, and directions', () => {
    render(<EventActions event={event} />);

    expect(screen.getByText('Add to calendar')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Google Calendar' }).getAttribute('href')).toMatch(
      /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/
    );
    const ics = screen.getByRole('link', { name: 'Apple / Outlook (.ics)' });
    expect(ics).toHaveAttribute('href', '/api/events/3/ics');
    expect(ics).toHaveAttribute('download', 'live-at-the-whiskey-barrel-2026-12-05.ics');
    expect(screen.getByRole('link', { name: 'Directions' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=123%20Main%20St%2C%20Fort%20Collins%2C%20CO'
    );
  });

  it('leaves out directions when the show has no location', () => {
    render(<EventActions event={{ ...event, venue: null, address: null }} />);
    expect(screen.queryByRole('link', { name: 'Directions' })).not.toBeInTheDocument();
  });
});
