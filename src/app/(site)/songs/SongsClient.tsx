'use client';

import { useMemo, useState } from 'react';
import { Disc3, Mail, Music, Search, Shuffle } from 'lucide-react';
import { siteConfig } from '@/data/site-config';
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

/** Text and dot colors per category. Full class names so Tailwind keeps them. */
const CATEGORY_STYLES: Record<SongCategory, { text: string; dot: string }> = {
  Country: { text: 'text-orange-300', dot: 'bg-orange-300' },
  'R&B / Soul': { text: 'text-rose-300', dot: 'bg-rose-300' },
  'Soft Rock': { text: 'text-sky-300', dot: 'bg-sky-300' },
  Pop: { text: 'text-fuchsia-300', dot: 'bg-fuchsia-300' },
  Rock: { text: 'text-red-400', dot: 'bg-red-400' },
  'Yacht Rock': { text: 'text-cyan-300', dot: 'bg-cyan-300' },
  'Folk Rock': { text: 'text-lime-300', dot: 'bg-lime-300' },
  "Children's": { text: 'text-yellow-200', dot: 'bg-yellow-200' },
};

const SETS = [1, 2, 3] as const;

const BAR_MAX_PX = 96;

type View = 'sets' | 'repertoire';
type GroupBy = 'decade' | 'category';

function groupSongs<K extends string>(
  songs: Song[],
  order: K[],
  keyOf: (song: Song) => K,
  compare: (a: Song, b: Song) => number
): [K, Song[]][] {
  const groups = new Map<K, Song[]>();
  for (const song of [...songs].sort(compare)) {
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

const bySetOrder = (a: Song, b: Song): number => a.number - b.number;
const byTitle = (a: Song, b: Song): number => a.title.localeCompare(b.title);

export function requestHref(song: Song): string {
  const subject = `Song request: ${song.title}`;
  const body = `Hi Kelso,\n\nI'd love to hear "${song.title}" (${song.artist}) at your next show!\n`;
  return `mailto:${siteConfig.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function CategoryTag({ category }: { category: SongCategory }): React.JSX.Element {
  return (
    <span className={cn('whitespace-nowrap italic', CATEGORY_STYLES[category].text)}>
      <span
        aria-hidden
        className={cn('mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle', CATEGORY_STYLES[category].dot)}
      />
      {category}
    </span>
  );
}

function SongRow({
  song,
  detail,
  dimmed,
  showSet,
}: {
  song: Song;
  detail: React.ReactNode;
  dimmed?: boolean;
  showSet?: boolean;
}): React.JSX.Element {
  return (
    <li className={cn('rounded-lg px-2 py-2 transition-all duration-300 hover:bg-amber-500/5', dimmed && 'opacity-25')}>
      <p className="font-semibold leading-snug text-white">{song.title}</p>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="text-zinc-400">{song.artist}</span>
        <span>
          {detail}
          {showSet && song.set ? <span className="text-zinc-500"> · Set {song.set}</span> : null}
        </span>
      </p>
    </li>
  );
}

function GroupHeading({ children, count }: { children: React.ReactNode; count?: number }): React.JSX.Element {
  return (
    <h4 className="mt-5 mb-1 flex items-baseline gap-2 border-b border-[rgba(245,158,11,0.15)] px-2 pb-1 text-sm font-bold uppercase tracking-wider text-amber-500 first:mt-0">
      {children}
      {count !== undefined && <span className="font-normal normal-case tracking-normal text-zinc-500">{count}</span>}
    </h4>
  );
}

function Chip({
  active,
  onClick,
  children,
  label,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  label?: string;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={label}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
        active ? 'bg-amber-500 text-zinc-950' : 'bg-[#1e1710] text-zinc-300 hover:bg-[#2a2010]'
      )}
    >
      {children}
    </button>
  );
}

function CategoryChips({
  songs,
  selected,
  onSelect,
  allLabel,
}: {
  songs: Song[];
  selected: SongCategory | null;
  onSelect: (category: SongCategory | null) => void;
  allLabel: string;
}): React.JSX.Element {
  return (
    <>
      <Chip active={selected === null} onClick={() => onSelect(null)}>
        {allLabel}
      </Chip>
      {countBy(songs, CATEGORY_ORDER, (song) => song.category).map(([key, count]) => (
        <Chip key={key} label={key} active={selected === key} onClick={() => onSelect(selected === key ? null : key)}>
          <span aria-hidden className={cn('h-2 w-2 rounded-full', CATEGORY_STYLES[key].dot)} />
          {key} <span className="opacity-60">{count}</span>
        </Chip>
      ))}
    </>
  );
}

function Jukebox({ songs }: { songs: Song[] }): React.JSX.Element {
  const [pick, setPick] = useState<Song | null>(null);
  const [spins, setSpins] = useState(0);

  function spin(): void {
    const choices = songs.filter((song) => song !== pick);
    setPick(choices[Math.floor(Math.random() * choices.length)] ?? null);
    setSpins((n) => n + 1);
  }

  return (
    <section
      aria-label="Spin the jukebox"
      className="mb-10 flex flex-col items-center gap-5 rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-500/10 via-[#100c07] to-[#100c07] p-6 sm:flex-row sm:p-8"
    >
      <button
        type="button"
        onClick={spin}
        aria-label="Spin the jukebox"
        className="group shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
      >
        <Disc3
          key={spins}
          className={cn(
            'h-20 w-20 text-amber-500 transition-transform group-hover:scale-105',
            spins > 0 && 'animate-[spin_0.6s_ease-out_1]'
          )}
        />
      </button>
      <div className="flex-1 text-center sm:text-left" aria-live="polite">
        {pick ? (
          <>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">Now playing</p>
            <p className="mt-1 font-display text-2xl font-bold text-white">{pick.title}</p>
            <p className="mt-1 text-zinc-400">
              {pick.artist}
              {pick.decade !== pick.artist && ` · ${pick.decade}`} · <CategoryTag category={pick.category} />
              {pick.set ? <span className="text-zinc-500"> · Set {pick.set}</span> : null}
            </p>
          </>
        ) : (
          <>
            <p className="font-display text-2xl font-bold text-white">Can&rsquo;t decide what to request?</p>
            <p className="mt-1 text-zinc-400">Spin the jukebox and let it pick a song from all {songs.length}.</p>
          </>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:items-end">
        <button
          type="button"
          onClick={spin}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 font-semibold text-zinc-950 transition-colors hover:bg-amber-400"
        >
          <Shuffle className="h-4 w-4" />
          {pick ? 'Spin again' : 'Spin the jukebox'}
        </button>
        {pick && (
          <a
            href={requestHref(pick)}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-amber-500/40 px-5 py-2.5 text-sm font-semibold text-amber-400 transition-colors hover:bg-amber-500/10"
          >
            <Mail className="h-4 w-4" />
            Request this song
          </a>
        )}
      </div>
    </section>
  );
}

function ThreeSets({ songs }: { songs: Song[] }): React.JSX.Element {
  const [spotlight, setSpotlight] = useState<SongCategory | null>(null);
  const setSongs = songs.filter((song) => song.set !== undefined);

  return (
    <div>
      <div role="group" aria-label="Spotlight a category" className="mb-6 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">Spotlight</span>
        <CategoryChips songs={setSongs} selected={spotlight} onSelect={setSpotlight} allLabel="Everything" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {SETS.map((set) => {
          const thisSet = songs.filter((song) => song.set === set);
          const lit = spotlight ? thisSet.filter((song) => song.category === spotlight).length : thisSet.length;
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
                <span className="text-sm font-normal text-zinc-400">
                  {spotlight ? `${lit} of ${thisSet.length} songs` : `${thisSet.length} songs`}
                </span>
              </h3>
              <div className="px-2 py-4">
                {groupSongs(thisSet, DECADE_ORDER, (song) => song.decade, bySetOrder).map(([decade, decadeSongs]) => (
                  <div key={decade}>
                    <GroupHeading>{decade}</GroupHeading>
                    <ul>
                      {decadeSongs.map((song) => (
                        <SongRow
                          key={song.number}
                          song={song}
                          detail={<CategoryTag category={song.category} />}
                          dimmed={spotlight !== null && song.category !== spotlight}
                        />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function DecadeTimeline({
  songs,
  selected,
  onSelect,
}: {
  songs: Song[];
  selected: SongDecade | null;
  onSelect: (decade: SongDecade | null) => void;
}): React.JSX.Element {
  const counts = countBy(songs, DECADE_ORDER, (song) => song.decade);
  const max = Math.max(...counts.map(([, count]) => count), 1);

  return (
    <div role="group" aria-label="Filter by decade">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Pick a decade</span>
        {selected && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="text-xs font-semibold text-amber-500 hover:text-amber-400"
          >
            Show all decades
          </button>
        )}
      </div>
      <div className="flex items-end gap-1.5 sm:gap-3">
        {counts.map(([decade, count]) => {
          const active = selected === decade;
          return (
            <button
              key={decade}
              type="button"
              aria-pressed={active}
              aria-label={`${decade}, ${count} songs`}
              onClick={() => onSelect(active ? null : decade)}
              className="group flex min-w-0 flex-1 flex-col items-center gap-1"
            >
              <span className={cn('text-xs tabular-nums', active ? 'text-amber-400' : 'text-zinc-500')}>{count}</span>
              <span
                className={cn(
                  'w-full rounded-t-md transition-all duration-300',
                  active
                    ? 'bg-amber-500'
                    : selected
                      ? 'bg-amber-500/20 group-hover:bg-amber-500/40'
                      : 'bg-amber-500/50 group-hover:bg-amber-500/80'
                )}
                style={{ height: `${Math.max(Math.round((count / max) * BAR_MAX_PX), 4)}px` }}
              />
              <span
                className={cn(
                  'w-full truncate text-center text-[11px] font-semibold sm:text-xs',
                  active ? 'text-amber-400' : 'text-zinc-400'
                )}
              >
                {decade === 'Traditional' ? 'Trad.' : decade}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Repertoire({ songs }: { songs: Song[] }): React.JSX.Element {
  const [searchQuery, setSearchQuery] = useState('');
  const [groupBy, setGroupBy] = useState<GroupBy>('decade');
  const [decade, setDecade] = useState<SongDecade | null>(null);
  const [category, setCategory] = useState<SongCategory | null>(null);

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
      ? groupSongs(filteredSongs, DECADE_ORDER, (song) => song.decade, byTitle)
      : groupSongs(filteredSongs, CATEGORY_ORDER, (song) => song.category, byTitle);

  return (
    <div>
      <div className="mb-6 space-y-6 rounded-xl border border-[rgba(245,158,11,0.12)] bg-[#100c07]/60 p-4 sm:p-6">
        <DecadeTimeline songs={songs} selected={decade} onSelect={setDecade} />

        <div role="group" aria-label="Filter by category" className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">Category</span>
          <CategoryChips songs={songs} selected={category} onSelect={setCategory} allLabel="All" />
        </div>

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
              className="rounded-xl border border-[rgba(245,158,11,0.12)] bg-[#100c07] px-2 py-4 sm:px-4"
            >
              <GroupHeading count={groupSongsList.length}>{key}</GroupHeading>
              <ul className="grid gap-x-8 md:grid-cols-2">
                {groupSongsList.map((song) => (
                  <SongRow
                    key={song.number}
                    song={song}
                    detail={
                      groupBy === 'decade' ? (
                        <CategoryTag category={song.category} />
                      ) : (
                        <span className="text-zinc-400">{song.decade}</span>
                      )
                    }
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

        <Jukebox songs={songs} />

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
            recording sets the era. Each song has one broad listening category.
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
