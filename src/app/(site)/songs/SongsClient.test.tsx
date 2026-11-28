// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Song } from '@/types';
import SongsClient, { requestHref } from './SongsClient';

const songs: Song[] = [
  {
    number: 1,
    title: 'Give Me Just A Little More Time',
    artist: 'Chairmen Of The Board',
    decade: '1970s',
    category: 'R&B / Soul',
    set: 1,
  },
  {
    number: 2,
    title: 'Walking in Memphis',
    artist: 'Marc Cohn / Lonestar',
    decade: '1990s',
    category: 'Soft Rock',
    set: 2,
  },
  { number: 3, title: 'Hey Mercedes', artist: 'Post Malone', decade: '2020s', category: 'Country', set: 3 },
  { number: 4, title: 'Jolene', artist: 'Dolly Parton', decade: '1970s', category: 'Country' },
  { number: 5, title: 'Muffin Man', artist: 'Traditional', decade: 'Traditional', category: "Children's" },
];

async function openRepertoire(): Promise<void> {
  await userEvent.click(screen.getByRole('tab', { name: /full repertoire/i }));
}

describe('SongsClient', () => {
  it('shows the three sets by default, with only set songs', () => {
    render(<SongsClient songs={songs} />);
    expect(screen.getByRole('tab', { name: 'The Three Sets' })).toHaveAttribute('aria-selected', 'true');

    const set1 = screen.getByRole('region', { name: /set 1/i });
    expect(within(set1).getByText('Give Me Just A Little More Time')).toBeInTheDocument();
    expect(within(set1).getByText('1970s')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /set 3/i })).getByText('Hey Mercedes')).toBeInTheDocument();
    expect(screen.queryByText('Jolene')).not.toBeInTheDocument();
  });

  it('does not show performance-list numbers', () => {
    render(<SongsClient songs={songs} />);
    const set1 = screen.getByRole('region', { name: /set 1/i });
    expect(within(set1).queryByText('1')).not.toBeInTheDocument();
  });

  it('spotlights a category across the sets', async () => {
    render(<SongsClient songs={songs} />);
    const spotlight = screen.getByRole('group', { name: /spotlight a category/i });
    await userEvent.click(within(spotlight).getByRole('button', { name: 'Country' }));

    expect(within(spotlight).getByRole('button', { name: 'Country' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Hey Mercedes').closest('li')).not.toHaveClass('opacity-25');
    expect(screen.getByText('Walking in Memphis').closest('li')).toHaveClass('opacity-25');
    expect(within(screen.getByRole('region', { name: /set 3/i })).getByText('1 of 1 songs')).toBeInTheDocument();
  });

  it('spins the jukebox to a random song with a request link', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    render(<SongsClient songs={songs} />);
    await userEvent.click(screen.getAllByRole('button', { name: /spin the jukebox/i })[0]);

    const jukebox = screen.getByRole('region', { name: /spin the jukebox/i });
    expect(within(jukebox).getByText('Give Me Just A Little More Time')).toBeInTheDocument();
    expect(within(jukebox).getByRole('link', { name: /request this song/i })).toHaveAttribute(
      'href',
      requestHref(songs[0])
    );
    vi.restoreAllMocks();
  });

  it('summarizes the repertoire by decade and category', () => {
    render(<SongsClient songs={songs} />);
    expect(screen.getByText('The Repertoire / 5 Songs')).toBeInTheDocument();
    expect(screen.getByText('1970s 2 • 1990s 1 • 2020s 1 • Traditional 1')).toBeInTheDocument();
    expect(screen.getByText("Country 2 • R&B / Soul 1 • Soft Rock 1 • Children's 1")).toBeInTheDocument();
  });

  it('lists every song in the full repertoire', async () => {
    render(<SongsClient songs={songs} />);
    await openRepertoire();
    expect(screen.getByText('Showing 5 of 5 songs')).toBeInTheDocument();
    expect(screen.getByText('Jolene')).toBeInTheDocument();
    expect(screen.getByText('Muffin Man')).toBeInTheDocument();
  });

  it('searches by title or artist, case-insensitively', async () => {
    render(<SongsClient songs={songs} />);
    await openRepertoire();
    const search = screen.getByPlaceholderText(/search by song title or artist/i);

    await userEvent.type(search, 'JOLENE');
    expect(screen.getByText('Showing 1 of 5 songs')).toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, 'malone');
    expect(screen.getByText('Showing 1 of 5 songs')).toBeInTheDocument();
    expect(screen.getByText('Hey Mercedes')).toBeInTheDocument();
  });

  it('filters by decade and category together', async () => {
    render(<SongsClient songs={songs} />);
    await openRepertoire();

    const decades = screen.getByRole('group', { name: /filter by decade/i });
    await userEvent.click(within(decades).getByRole('button', { name: /1970s/ }));
    expect(screen.getByText('Showing 2 of 5 songs')).toBeInTheDocument();

    const categories = screen.getByRole('group', { name: /filter by category/i });
    await userEvent.click(within(categories).getByRole('button', { name: /country/i }));
    expect(screen.getByText('Showing 1 of 5 songs')).toBeInTheDocument();
    expect(screen.getByText('Jolene')).toBeInTheDocument();

    await userEvent.click(within(decades).getByRole('button', { name: 'Show all decades' }));
    expect(screen.getByText('Showing 2 of 5 songs')).toBeInTheDocument();
  });

  it('regroups by category', async () => {
    render(<SongsClient songs={songs} />);
    await openRepertoire();
    await userEvent.click(screen.getByRole('button', { name: 'Category' }));

    const headings = screen.getAllByRole('heading', { level: 4 }).map((h) => h.firstChild?.textContent);
    expect(headings).toEqual(['Country', 'R&B / Soul', 'Soft Rock', "Children's"]);
  });

  it('shows an empty state when nothing matches', async () => {
    render(<SongsClient songs={songs} />);
    await openRepertoire();
    await userEvent.type(screen.getByPlaceholderText(/search by song title or artist/i), 'zzz');
    expect(screen.getByText('No Songs Found')).toBeInTheDocument();
  });
});
