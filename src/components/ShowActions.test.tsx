// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { testShow } from '@/lib/shows/test-show';
import { ShowActions } from './ShowActions';

describe('ShowActions', () => {
  it('offers Google Calendar, an .ics download, and directions', () => {
    render(<ShowActions show={testShow({ id: 3 })} />);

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
    render(<ShowActions show={testShow({ venue: null, address: null })} />);
    expect(screen.queryByRole('link', { name: 'Directions' })).not.toBeInTheDocument();
  });
});
