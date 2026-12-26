import { Metadata } from 'next';
import { Calendar, MapPin, ExternalLink } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/Card';
import { buttonClasses } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { JsonLd } from '@/components/JsonLd';
import { ShowActions } from '@/components/ShowActions';
import { ShowMoreList } from '@/components/ShowMoreList';
import { Reveal } from '@/components/ui/Reveal';
import { siteConfig } from '@/data/site-config';
import { getPastShows, getUpcomingShows, type Show } from '@/lib/shows';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Upcoming Shows',
  description:
    'Catch Kelso Kelly live at venues across Fort Collins, Loveland, Greeley, and Northern Colorado. View the full show schedule and get tickets.',
  alternates: { canonical: '/schedule' },
};

function ShowCard({ show, isPast = false }: { show: Show; isPast?: boolean }) {
  const { month, day } = show.dateLabels;
  return (
    <Card hover={!isPast} className={isPast ? 'opacity-50' : ''}>
      <CardContent className="p-0 flex overflow-hidden">
        {/* Date block */}
        <div className="bg-amber-500/10 border-r border-amber-500/15 px-5 py-5 flex flex-col items-center justify-center min-w-[72px] shrink-0">
          <span className="text-[10px] font-semibold tracking-widest uppercase text-amber-500 mb-1">{month}</span>
          <span className="font-display text-4xl font-black text-white leading-none">{day}</span>
        </div>

        {/* Content */}
        <div className="p-5 flex-1 min-w-0">
          <h3 className="text-lg font-semibold text-white mb-2 leading-snug">{show.title}</h3>

          <div className="space-y-1.5 mb-3">
            <div className="flex items-center gap-2 text-zinc-400 text-sm">
              <Calendar className="h-3.5 w-3.5 flex-shrink-0 text-amber-500/70" />
              <span>{show.dateLabels.long}</span>
            </div>

            {show.venue && (
              <div className="flex items-start gap-2 text-zinc-400">
                <MapPin className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-amber-500/70" />
                <div>
                  <span className="text-sm font-medium text-zinc-300">{show.venue}</span>
                  {show.address && <p className="text-sm">{show.address}</p>}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {show.timeLabel && (
              <span className="inline-block text-[11px] font-medium tracking-wide text-amber-500 bg-amber-500/10 rounded px-2 py-0.5">
                {show.timeLabel}
              </span>
            )}
            {show.description && <p className="text-zinc-500 text-sm">{show.description}</p>}
          </div>

          {!isPast && <ShowActions show={show} className="mt-3" />}

          {show.ticketUrl && !isPast && (
            <div className="mt-3">
              <a
                href={show.ticketUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses({ size: 'sm', className: 'gap-2' })}
              >
                Get Tickets
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default async function SchedulePage() {
  let upcomingShows: Show[] = [];
  let pastShows: Show[] = [];

  try {
    const [upcoming, past] = await Promise.all([getUpcomingShows(), getPastShows()]);
    upcomingShows = upcoming;
    pastShows = past;
  } catch (error) {
    console.warn('Unable to fetch shows:', error);
  }

  const showsSchema =
    upcomingShows.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          itemListElement: upcomingShows.map((show: Show, index: number) => ({
            '@type': 'ListItem',
            position: index + 1,
            item: {
              '@type': 'MusicEvent',
              name: show.title,
              startDate: show.isoStart,
              ...(show.isoEnd && { endDate: show.isoEnd }),
              performer: {
                '@type': 'MusicGroup',
                name: 'Kelso Kelly',
                url: siteConfig.url,
              },
              location: show.venue
                ? {
                    '@type': 'Place',
                    name: show.venue,
                    address: show.address || 'Northern Colorado',
                  }
                : {
                    '@type': 'Place',
                    address: {
                      '@type': 'PostalAddress',
                      addressRegion: 'CO',
                      addressCountry: 'US',
                    },
                  },
              url: show.ticketUrl || `${siteConfig.url}/schedule`,
              ...(show.description && { description: show.description }),
            },
          })),
        }
      : null;

  return (
    <div className="min-h-screen py-24">
      {showsSchema && <JsonLd data={showsSchema} />}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeader title="Upcoming Shows" subtitle="Catch Kelso live at venues across Northern Colorado" />

        {upcomingShows.length > 0 ? (
          <div className="space-y-4">
            {upcomingShows.map((show: Show, index: number) => (
              <Reveal key={show.id} delay={Math.min(index, 4) * 80}>
                <div id={`show-${show.id}`} className="scroll-mt-24">
                  <ShowCard show={show} />
                </div>
              </Reveal>
            ))}
          </div>
        ) : (
          <div className="text-center py-16">
            <Calendar className="h-16 w-16 text-zinc-700 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-white mb-2">No Upcoming Shows</h3>
            <p className="text-zinc-400">Check back soon for new show announcements!</p>
          </div>
        )}

        {pastShows.length > 0 && (
          <div className="mt-16">
            <h2 className="font-display text-2xl font-bold text-white mb-8">Past Shows</h2>
            <ShowMoreList initialCount={5} step={10} buttonLabel="Show more past shows">
              {pastShows.map((show: Show) => (
                <Reveal key={show.id}>
                  <ShowCard show={show} isPast />
                </Reveal>
              ))}
            </ShowMoreList>
          </div>
        )}
      </div>
    </div>
  );
}
