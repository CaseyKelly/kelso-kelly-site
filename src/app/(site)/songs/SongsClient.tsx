'use client';

import { useMemo, useState } from 'react';
import { Music, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Song, SongCategory, SongDecade } from '@/types';

export const DECADE_ORDER: SongDecade[] = [
  '1960s',
  '1970s',
  '1980s',
  '1990s',
  '2000s',
  '2010s',
  '2020s',
  'Traditional',
];

export const CATEGORY_ORDER: SongCategory[] = [
  'Country',
  'R&B / Soul',
  'Soft Rock',
  'Pop',
  'Rock',
  'Yacht Rock',
  'Folk Rock',
  "Children's",
];

const SETS = [1, 2, 3] as const;

type View = 'sets' | 'repertoire';
type GroupBy = 'decade' | 'category';

function groupSongs<K extends string>(songs: Song[], order: K[], keyOf: (song: Song) => K): [K, Song[]][] {
  const groups = new Map<K, Song[]>();
  for (const song of [...songs].sort((a, b) => a.number - b.number)) {
    const key = keyOf(song);
    groups.set(key, [...(groups.get(key) ?? []), song]);
  }
  return order.filter((key) => groups.has(key)).map((key) => [key, groups.get(key) ?? []]);
}

function countBy<K extends string>(songs: Song[], order: K[], keyOf: (song: Song) => K): [K, number][] {
  return order
    .map((key): [K, number] => [key, songs.filter((song) => keyOf(song) === key).length])
    .filter(([, count]) => count > 0);
}

function SongRow({ song, detail, showSet }: { song: Song; detail: string; showSet?: boolean }): React.JSX.Element {
  return (
    <li className="grid grid-cols-[2.25rem_1fr] gap-x-2 py-2">
      <span className="pt-0.5 text-right text-sm tabular-nums text-zinc-500">{song.number}</span>
      <div className="min-w-0">
        <p className="font-semibold leading-snug text-white">{song.title}</p>
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="text-zinc-400">{song.artist}</span>
          <span className="italic text-amber-500/80">
            {detail}
            {showSet && song.set ? <span className="not-italic text-zinc-500"> · Set {song.set}</span> : null}
          </span>
        </p>
      </div>
    </li>
  );
}

function GroupHeading({ children, count }: { children: React.ReactNode; count?: number }): React.JSX.Element {
  return (
    <h4 className="mt-5 mb-1 flex items-baseline gap-2 border-b border-[rgba(245,158,11,0.15)] pb-1 text-sm font-bold uppercase tracking-wider text-amber-500 first:mt-0">
      {children}
      {count !== undefined && <span className="font-normal normal-case tracking-normal text-zinc-500">{count}</span>}
    </h4>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
        active ? 'bg-amber-500 text-zinc-950' : 'bg-[#1e1710] text-zinc-300 hover:bg-[#2a2010]'
      )}
    >
      {children}
    </button>
  );
}

function ThreeSets({ songs }: { songs: Song[] }): React.JSX.Element {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {SETS.map((set) => {
        const setSongs = songs.filter((song) => song.set === set);
        return (
          <section
            key={set}
            aria-labelledby={`set-${set}-heading`}
            className="overflow-hidden rounded-xl border border-[rgba(245,158,11,0.12)] bg-[#100c07]"
          >
            <h3
              id={`set-${set}-heading`}
              className="flex items-baseline justify-between bg-amber-500/15 px-4 py-2 font-display text-lg font-bold text-amber-400"
            >
              Set {set}
              <span className="text-sm font-normal text-zinc-400">{setSongs.length} songs</span>
            </h3>
            <div className="px-4 py-4">
              {groupSongs(setSongs, DECADE_ORDER, (song) => song.decade).map(([decade, decadeSongs]) => (
                <div key={decade}>
                  <GroupHeading>{decade}</GroupHeading>
                  <ul>
                    {decadeSongs.map((song) => (
                      <SongRow key={song.number} song={song} detail={song.category} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Repertoire({ songs }: { songs: Song[] }): React.JSX.Element {
  const [searchQuery, setSearchQuery] = useState('');
  const [groupBy, setGroupBy] = useState<GroupBy>('decade');
  const [decade, setDecade] = useState<SongDecade | null>(null);
  const [category, setCategory] = useState<SongCategory | null>(null);

  const decadeCounts = useMemo(() => countBy(songs, DECADE_ORDER, (song) => song.decade), [songs]);
  const categoryCounts = useMemo(() => countBy(songs, CATEGORY_ORDER, (song) => song.category), [songs]);

  const filteredSongs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return songs.filter(
      (song) =>
        (query === '' || song.title.toLowerCase().includes(query) || song.artist.toLowerCase().includes(query)) &&
        (decade === null || song.decade === decade) &&
        (category === null || song.category === category)
    );
  }, [songs, searchQuery, decade, category]);

  const groups =
    groupBy === 'decade'
      ? groupSongs(filteredSongs, DECADE_ORDER, (song) => song.decade)
      : groupSongs(filteredSongs, CATEGORY_ORDER, (song) => song.category);

  return (
    <div>
      <div className="mb-6 space-y-4">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            aria-label="Search songs"
            placeholder="Search by song title or artist..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-[rgba(245,158,11,0.15)] bg-[#100c07] py-3 pl-12 pr-4 text-white transition-all placeholder:text-zinc-500 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div role="group" aria-label="Filter by decade" className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-xs font-semibold uppercase tracking-wider text-zinc-500">Decade</span>
          <Chip active={decade === null} onClick={() => setDecade(null)}>
            All
          </Chip>
          {decadeCounts.map(([key, count]) => (
            <Chip key={key} active={decade === key} onClick={() => setDecade(decade === key ? null : key)}>
              {key} <span className="opacity-60">{count}</span>
            </Chip>
          ))}
        </div>

        <div role="group" aria-label="Filter by category" className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-xs font-semibold uppercase tracking-wider text-zinc-500">Category</span>
          <Chip active={category === null} onClick={() => setCategory(null)}>
            All
          </Chip>
          {categoryCounts.map(([key, count]) => (
            <Chip key={key} active={category === key} onClick={() => setCategory(category === key ? null : key)}>
              {key} <span className="opacity-60">{count}</span>
            </Chip>
          ))}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-500">
        <span>
          Showing {filteredSongs.length} of {songs.length} songs
        </span>
        <div role="group" aria-label="Group songs by" className="flex items-center gap-1">
          <span className="mr-1">Group by</span>
          <Chip active={groupBy === 'decade'} onClick={() => setGroupBy('decade')}>
            Decade
          </Chip>
          <Chip active={groupBy === 'category'} onClick={() => setGroupBy('category')}>
            Category
          </Chip>
        </div>
      </div>

      {filteredSongs.length > 0 ? (
        <div className="space-y-6">
          {groups.map(([key, groupSongsList]) => (
            <section
              key={key}
              className="rounded-xl border border-[rgba(245,158,11,0.12)] bg-[#100c07] px-4 py-4 sm:px-6"
            >
              <GroupHeading count={groupSongsList.length}>{key}</GroupHeading>
              <ul className="grid gap-x-8 md:grid-cols-2">
                {groupSongsList.map((song) => (
                  <SongRow
                    key={song.number}
                    song={song}
                    detail={groupBy === 'decade' ? song.category : song.decade}
                    showSet
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="py-16 text-center">
          <Music className="mx-auto mb-4 h-16 w-16 text-zinc-700" />
          <h3 className="mb-2 text-xl font-semibold text-white">No Songs Found</h3>
          <p className="text-zinc-400">Try adjusting your search or filter criteria.</p>
        </div>
      )}
    </div>
  );
}

export default function SongsClient({ songs }: { songs: Song[] }): React.JSX.Element {
  const [view, setView] = useState<View>('sets');

  const decadeCounts = countBy(songs, DECADE_ORDER, (song) => song.decade);
  const categoryCounts = countBy(songs, CATEGORY_ORDER, (song) => song.category);

  const tabs: { id: View; label: string }[] = [
    { id: 'sets', label: 'The Three Sets' },
    { id: 'repertoire', label: `Full Repertoire (${songs.length})` },
  ];

  return (
    <div className="min-h-screen py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <header className="mb-10 text-center">
          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.2em] text-amber-500">
            Kelso Kelly Solo / Cattywampus Duo
          </p>
          <h2 className="font-display text-3xl font-bold text-white md:text-4xl">Song List</h2>
          <p className="mx-auto mt-4 max-w-2xl text-lg italic text-zinc-400">
            Cool Songs You Forgot You Knew &bull; New Songs You&rsquo;ll Wish You Knew
          </p>
        </header>

        <div role="tablist" aria-label="Song list view" className="mb-8 flex justify-center gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={view === tab.id}
              aria-controls={`panel-${tab.id}`}
              onClick={() => setView(tab.id)}
              className={cn(
                'rounded-full px-5 py-2 text-sm font-semibold transition-colors',
                view === tab.id
                  ? 'bg-amber-500 text-zinc-950'
                  : 'border border-[rgba(245,158,11,0.25)] text-zinc-300 hover:bg-amber-500/10'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`panel-${view}`} aria-labelledby={`tab-${view}`}>
          {view === 'sets' ? <ThreeSets songs={songs} /> : <Repertoire songs={songs} />}
        </div>

        <section className="mt-12 rounded-xl border border-[rgba(245,158,11,0.12)] bg-[#100c07]/60 p-6">
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-amber-500">
            The Repertoire / {songs.length} Songs
          </h3>
          <p className="font-semibold text-zinc-200">
            {decadeCounts.map(([key, count]) => `${key} ${count}`).join(' • ')}
          </p>
          <p className="mt-1 text-zinc-400">{categoryCounts.map(([key, count]) => `${key} ${count}`).join(' • ')}</p>
          <p className="mt-4 text-sm text-zinc-500">
            Decades follow the reference recording&rsquo;s first release. Where covers span decades, the earlier listed
            recording sets the era. Each song has one broad listening category. Song numbers match the performance list.
          </p>
        </section>

        <div className="mt-6 rounded-xl border border-[rgba(245,158,11,0.12)] bg-[#100c07]/60 p-6 text-center">
          <p className="text-zinc-400">
            Don&apos;t see a song you&apos;d like to hear?{' '}
            <a href="/contact" className="text-amber-500 transition-colors hover:text-amber-400">
              Contact Kelso
            </a>{' '}
            with requests — he&apos;s always learning new material!
          </p>
        </div>
      </div>
    </div>
  );
}
