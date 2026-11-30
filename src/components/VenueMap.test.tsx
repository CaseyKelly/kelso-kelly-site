// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VenueMap } from './VenueMap';
import type { VenueMapData } from '@/lib/venue-map';

const data: VenueMapData = {
  aspect: 1.5,
  pins: [
    {
      key: 'aggie',
      name: 'The Aggie Theatre',
      address: '204 S College Ave, Fort Collins, CO',
      showCount: 3,
      upcomingCount: 0,
      nextShow: null,
      lastShow: '2026-11-15',
      x: 40,
      y: 30,
    },
    {
      key: 'barrel',
      name: 'The Whiskey Barrel',
      address: null,
      showCount: 1,
      upcomingCount: 1,
      nextShow: '2026-12-05',
      lastShow: null,
      x: 60,
      y: 50,
    },
  ],
  clusters: [],
  towns: [{ name: 'Fort Collins', x: 41, y: 28 }],
  foothillsX: 20,
  interstate: [
    { x: 50, y: 0 },
    { x: 50, y: 100 },
  ],
  unmappedCount: 2,
};

data.clusters = data.pins.map((pin) => ({
  key: pin.key,
  venues: [pin],
  showCount: pin.showCount,
  upcomingCount: pin.upcomingCount,
  x: pin.x,
  y: pin.y,
}));

describe('VenueMap', () => {
  it('renders a labelled pin per venue, town labels, and the unmapped count', () => {
    render(<VenueMap data={data} />);

    expect(screen.getByRole('button', { name: 'The Aggie Theatre: 3 shows · last on Nov 15, 2026' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'The Whiskey Barrel: 1 show · next on Dec 5, 2026' })).toHaveStyle({
      left: '60%',
      top: '50%',
    });
    expect(screen.getByText('Fort Collins')).toBeInTheDocument();
    expect(screen.getByText('+ 2 shows not on the map')).toBeInTheDocument();
  });

  it('shows venue details when a pin is tapped, and closes them', async () => {
    const user = userEvent.setup();
    render(<VenueMap data={data} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /The Aggie Theatre/ }));
    const details = screen.getByRole('status');
    expect(details).toHaveTextContent('The Aggie Theatre');
    expect(details).toHaveTextContent('204 S College Ave, Fort Collins, CO');
    expect(details).toHaveTextContent('3 shows · last on Nov 15, 2026');

    await user.click(screen.getByRole('button', { name: /The Whiskey Barrel/ }));
    expect(screen.getByRole('status')).toHaveTextContent('next on Dec 5, 2026');

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('lists every venue of a merged marker', async () => {
    const user = userEvent.setup();
    const [aggie, barrel] = data.pins;
    render(
      <VenueMap
        data={{
          ...data,
          clusters: [{ key: 'barrel', venues: [barrel, aggie], showCount: 4, upcomingCount: 1, x: 60, y: 50 }],
        }}
      />
    );

    const marker = screen.getByRole('button', {
      name: '2 venues, 4 shows: The Whiskey Barrel, The Aggie Theatre',
    });
    expect(marker).toHaveTextContent('2');
    await user.click(marker);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('The Whiskey Barrel'),
      expect.stringContaining('The Aggie Theatre'),
    ]);
  });
});
