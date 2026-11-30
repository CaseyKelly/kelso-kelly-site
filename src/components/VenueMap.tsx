'use client';

import { useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { VenueCluster, VenueMapData, VenuePin } from '@/lib/venue-map';

function formatDay(dateKey: string): string {
  return new Date(`${dateKey}T12:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function markerSize(cluster: VenueCluster): number {
  // 12px for one show, growing gently with each repeat visit, capped at 28px;
  // a few px more for merged venues so their count fits.
  const base = Math.min(28, 12 + Math.sqrt(cluster.showCount - 1) * 5);
  return cluster.venues.length > 1 ? Math.max(base, 20) : base;
}

function pinSummary(pin: VenuePin): string {
  const shows = `${pin.showCount} ${pin.showCount === 1 ? 'show' : 'shows'}`;
  if (pin.nextShow) return `${shows} · next on ${formatDay(pin.nextShow)}`;
  if (pin.lastShow) return `${shows} · last on ${formatDay(pin.lastShow)}`;
  return shows;
}

function clusterLabel(cluster: VenueCluster): string {
  if (cluster.venues.length === 1) return `${cluster.venues[0].name}: ${pinSummary(cluster.venues[0])}`;
  const shows = `${cluster.showCount} ${cluster.showCount === 1 ? 'show' : 'shows'}`;
  return `${cluster.venues.length} venues, ${shows}: ${cluster.venues.map((v) => v.name).join(', ')}`;
}

/** A jagged north-south ridgeline at x, optionally closed off to the west edge as a filled shape. */
function ridge(x: number, seed: number, closed = false): string {
  const points = Array.from({ length: 21 }, (_, i) => {
    const jitter = Math.sin((i + seed) * 2.3) * 1.2 + Math.sin((i + seed) * 0.7) * 0.8;
    return `${Math.max(0, x + jitter).toFixed(2)},${i * 5}`;
  });
  return closed ? `M0,0 L${points.join(' L')} L0,100 Z` : `M${points.join(' L')}`;
}

function polyline(points: { x: number; y: number }[], aspect: number): string {
  return points.map((p) => `${(p.x * aspect).toFixed(2)},${p.y.toFixed(2)}`).join(' ');
}

/** Stylized map of the venues Kelso has played, with upcoming venues pulsing. */
export function VenueMap({ data }: { data: VenueMapData }): React.JSX.Element {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = data.clusters.find((c) => c.key === selectedKey) ?? null;
  // SVG coordinates: 100 units tall, 100 * aspect wide, matching the percentage positions.
  const width = 100 * data.aspect;

  return (
    <div>
      <div
        className="relative w-full overflow-hidden rounded-2xl border border-amber-500/15 bg-[#0d0905]"
        style={{ aspectRatio: data.aspect }}
      >
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${width} 100`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
        >
          <defs>
            <pattern id="venue-map-grid" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M 8 0 L 0 0 0 8" fill="none" stroke="rgba(245,158,11,0.06)" strokeWidth="0.25" />
            </pattern>
            <radialGradient id="venue-map-glow" cx="50%" cy="45%" r="65%">
              <stop offset="0%" stopColor="rgba(245,158,11,0.10)" />
              <stop offset="100%" stopColor="rgba(245,158,11,0)" />
            </radialGradient>
            <linearGradient id="venue-map-foothills" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="rgba(245,158,11,0.04)" />
              <stop offset="100%" stopColor="rgba(245,158,11,0.12)" />
            </linearGradient>
          </defs>
          <rect width={width} height="100" fill="url(#venue-map-grid)" />
          <rect width={width} height="100" fill="url(#venue-map-glow)" />
          {/* Foothills of the Rockies, with a couple of ridgelines behind them */}
          <path d={ridge(data.foothillsX * data.aspect, 0, true)} fill="url(#venue-map-foothills)" />
          {[5, 11].map((offset) => (
            <path
              key={offset}
              d={ridge(data.foothillsX * data.aspect - offset, offset)}
              fill="none"
              stroke="rgba(245,158,11,0.10)"
              strokeWidth="0.4"
            />
          ))}
          <polyline
            points={polyline(data.interstate, data.aspect)}
            fill="none"
            stroke="rgba(161,161,170,0.35)"
            strokeWidth="0.5"
            strokeDasharray="1.5 1.2"
          />
        </svg>

        {data.towns.map((town) => (
          <span
            key={town.name}
            aria-hidden="true"
            className="pointer-events-none absolute -translate-x-1/2 translate-y-1 whitespace-nowrap text-[10px] font-medium uppercase tracking-widest text-zinc-500 sm:text-xs"
            style={{ left: `${town.x}%`, top: `${town.y}%` }}
          >
            <span className="absolute left-1/2 -top-1.5 h-1 w-1 -translate-x-1/2 rounded-full bg-zinc-600" />
            {town.name}
          </span>
        ))}

        {data.clusters.map((cluster) => {
          const size = markerSize(cluster);
          const upcoming = cluster.upcomingCount > 0;
          const isSelected = cluster.key === selectedKey;
          const count = cluster.venues.length;
          return (
            <button
              key={cluster.key}
              type="button"
              aria-label={clusterLabel(cluster)}
              aria-pressed={isSelected}
              onClick={() => setSelectedKey(cluster.key)}
              className="group absolute -translate-x-1/2 -translate-y-1/2 rounded-full p-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              style={{ left: `${cluster.x}%`, top: `${cluster.y}%` }}
            >
              {upcoming && (
                <span
                  aria-hidden="true"
                  className="map-ping absolute inset-2 rounded-full bg-amber-400"
                  style={{ width: size, height: size }}
                />
              )}
              <span
                aria-hidden="true"
                className={cn(
                  'relative flex items-center justify-center rounded-full border-2 text-[10px] font-bold text-zinc-950 transition-transform group-hover:scale-125',
                  upcoming ? 'border-amber-200 bg-amber-400' : 'border-amber-500/60 bg-amber-700/70 text-amber-100',
                  isSelected && 'scale-125 ring-4 ring-amber-400/30'
                )}
                style={{ width: size, height: size }}
              >
                {count > 1 ? count : null}
              </span>
            </button>
          );
        })}

        {selected && (
          <div
            role="status"
            className="absolute bottom-3 left-3 right-3 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-black/75 p-3 backdrop-blur-md sm:right-auto sm:max-w-xs"
          >
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <ul className="max-h-40 min-w-0 flex-1 space-y-2 overflow-y-auto">
              {selected.venues.map((venue) => (
                <li key={venue.key}>
                  <p className="font-semibold leading-snug text-white">{venue.name}</p>
                  {venue.address && <p className="truncate text-xs text-zinc-400">{venue.address}</p>}
                  <p className="text-sm text-amber-400">{pinSummary(venue)}</p>
                </li>
              ))}
            </ul>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setSelectedKey(null)}
              className="rounded p-0.5 text-zinc-500 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-zinc-500">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-amber-200 bg-amber-400" /> Upcoming show
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-amber-500/60 bg-amber-700/70" /> Played here
          </span>
          <span>Bigger pins, more shows · numbers group nearby venues</span>
        </div>
        {data.unmappedCount > 0 && (
          <span>
            + {data.unmappedCount} {data.unmappedCount === 1 ? 'show' : 'shows'} not on the map
          </span>
        )}
      </div>
    </div>
  );
}
