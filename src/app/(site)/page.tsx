import Link from 'next/link';
import Image from 'next/image';
import { Mail, MapPin, ArrowRight } from 'lucide-react';
import { buttonClasses } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent } from '@/components/ui/Card';
import { ParallaxHeroImage } from '@/components/ui/ParallaxHeroImage';
import { JsonLd } from '@/components/JsonLd';
import { EventActions } from '@/components/EventActions';
import { NextShowCountdown } from '@/components/NextShowCountdown';
import { Equalizer } from '@/components/ui/Equalizer';
import { Reveal } from '@/components/ui/Reveal';
import { SoundwaveDivider } from '@/components/ui/SoundwaveDivider';
import { siteConfig } from '@/data/site-config';
import { getUpcomingEvents, getVideos, DbEvent, DbVideo } from '@/lib/db';
import { toCountdownShow } from '@/lib/next-show';

export const revalidate = 60;

function getYouTubeId(url: string): string | null {
  if (!url) return null;

  try {
    const patterns = [
      /(?:youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{10,12})/,
      /(?:youtu\.be\/)([a-zA-Z0-9_-]{10,12})/,
      /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{10,12})/,
      /(?:youtube\.com\/v\/)([a-zA-Z0-9_-]{10,12})/,
      /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{10,12})/,
    ];

    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match && match[1]) {
        return match[1];
      }
    }

    console.warn('Could not extract YouTube ID from URL:', url);
    return null;
  } catch (error) {
    console.error('Error parsing YouTube URL:', error);
    return null;
  }
}

function parseEventDate(dateStr: string): { month: string; day: string } {
  const date = new Date(dateStr);
  return {
    month: date.toLocaleString('en-US', { month: 'short' }).toUpperCase(),
    day: String(date.getDate()),
  };
}

export default async function HomePage() {
  let upcomingEvents: DbEvent[] = [];
  let videos: DbVideo[] = [];
  try {
    upcomingEvents = await getUpcomingEvents();
  } catch (error) {
    console.warn('Unable to fetch events:', error);
  }
  try {
    videos = await getVideos();
  } catch (error) {
    console.warn('Unable to fetch videos:', error);
  }
  const displayEvents = upcomingEvents.slice(0, 3);
  // A few, so the countdown can roll on to the next show once one finishes.
  const countdownShows = upcomingEvents.slice(0, 5).map(toCountdownShow);
  const featuredVideo = videos.length > 0 ? videos[0] : null;

  const personSchema = {
    '@context': 'https://schema.org',
    '@type': 'MusicGroup',
    name: 'Kelso Kelly',
    url: 'https://www.kelsokellymusic.com',
    description: siteConfig.description,
    genre: siteConfig.genres,
    image: 'https://www.kelsokellymusic.com/images/kelso-performing-in-trees-optimized.webp',
    sameAs: [siteConfig.socialLinks.facebook],
    location: {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Fort Collins',
        addressRegion: 'CO',
        addressCountry: 'US',
      },
    },
    areaServed: [
      { '@type': 'City', name: 'Fort Collins', containedInPlace: { '@type': 'State', name: 'Colorado' } },
      { '@type': 'City', name: 'Loveland', containedInPlace: { '@type': 'State', name: 'Colorado' } },
      { '@type': 'City', name: 'Greeley', containedInPlace: { '@type': 'State', name: 'Colorado' } },
      { '@type': 'City', name: 'Windsor', containedInPlace: { '@type': 'State', name: 'Colorado' } },
      { '@type': 'City', name: 'Longmont', containedInPlace: { '@type': 'State', name: 'Colorado' } },
      { '@type': 'City', name: 'Boulder', containedInPlace: { '@type': 'State', name: 'Colorado' } },
    ],
  };

  return (
    <div className="flex flex-col">
      <JsonLd data={personSchema} />
      {/* Hero Section */}
      <section className="relative min-h-[90vh] flex items-end overflow-hidden">
        <ParallaxHeroImage src="/images/kelso-performing-in-trees-optimized.webp" alt="Kelso Kelly performing live" />

        {/* Decorative watermark */}
        <div
          aria-hidden="true"
          className="absolute top-0 right-0 font-display font-black text-amber-400 select-none pointer-events-none leading-none"
          style={{ fontSize: 'clamp(120px, 28vw, 400px)', opacity: 0.05, lineHeight: 1 }}
        >
          KK
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-20 w-full">
          <div className="animate-fade-in max-w-2xl">
            <p className="hero-text text-amber-300 text-xs sm:text-sm font-semibold tracking-[0.2em] uppercase mb-4 max-w-48 sm:max-w-none">
              Northern Colorado Musician
            </p>

            <h1
              className="animate-fade-in animation-delay-100 font-display font-black text-white drop-shadow-2xl leading-[0.9] mb-6"
              style={{ fontSize: 'clamp(4rem, 12vw, 9rem)' }}
            >
              Kelso
              <br />
              <em className="italic text-amber-400 not-italic" style={{ fontStyle: 'italic' }}>
                Kelly
              </em>
            </h1>

            <p className="animate-fade-in animation-delay-200 hero-text text-lg md:text-xl md:font-medium text-white max-w-xl mb-6 leading-relaxed">
              {siteConfig.description}
            </p>

            <div className="animate-fade-in animation-delay-200 flex flex-wrap gap-2 mb-10">
              {siteConfig.genres.map((genre: string) => (
                <Badge
                  key={genre}
                  variant="amber"
                  className="border-amber-400/50 bg-black/60 text-amber-300 backdrop-blur-md"
                >
                  {genre}
                </Badge>
              ))}
            </div>

            <div className="animate-fade-in animation-delay-300 flex flex-wrap items-center gap-4">
              <Link href="/contact" className={buttonClasses({ size: 'lg', className: 'gap-2' })}>
                <Mail className="h-5 w-5" />
                Book a Show
              </Link>
              <div className="w-px h-6 bg-white/20" />
              <Link
                href="/schedule"
                className="hero-text text-white hover:text-amber-300 transition-colors text-sm font-semibold tracking-wide flex items-center gap-1"
              >
                See Schedule <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {countdownShows.length > 0 && (
              <div className="animate-fade-in animation-delay-300 mt-8">
                <NextShowCountdown shows={countdownShows} />
              </div>
            )}
          </div>
        </div>

        <div className="absolute bottom-0 left-0 right-0 h-40 bg-gradient-to-t from-[#0a0704] to-transparent" />
      </section>

      {/* Featured Video Section */}
      {featuredVideo && (
        <section className="py-12 md:py-16 bg-[#070504]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <Reveal className="text-center mb-8">
              <Equalizer className="mb-4 h-5" bars={5} />
              <h2 className="font-display text-3xl md:text-4xl font-bold text-white mb-4">Watch Kelso Perform</h2>
              <p className="text-zinc-400 text-lg">Experience the energy and artistry of a live performance</p>
            </Reveal>

            <Reveal className="max-w-5xl mx-auto" delay={100}>
              <div className="relative aspect-video overflow-hidden bg-zinc-900 shadow-2xl shadow-black/60">
                {(() => {
                  const youtubeId = getYouTubeId(featuredVideo.youtube_url);
                  return youtubeId ? (
                    <iframe
                      src={`https://www.youtube.com/embed/${youtubeId}?rel=0`}
                      title={featuredVideo.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      className="absolute inset-0 w-full h-full border-0"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4">
                      <p className="text-zinc-500 text-sm text-center">Unable to load video</p>
                    </div>
                  );
                })()}
              </div>
              {featuredVideo.description && (
                <p className="text-center text-zinc-400 mt-6">{featuredVideo.description}</p>
              )}
              <div className="text-center mt-6">
                <Link href="/media" className={buttonClasses({ variant: 'secondary', className: 'gap-2' })}>
                  View All Videos &amp; Photos
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      )}

      <SoundwaveDivider className="bg-[#070504] pb-2" />

      {/* Upcoming Shows */}
      <section className="py-12 md:py-16 bg-[#0a0704]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Reveal className="text-center mb-10">
            <h2 className="font-display text-3xl md:text-4xl font-bold text-white mb-4">Upcoming Shows</h2>
            <p className="text-zinc-400 text-lg">Catch Kelso live at these upcoming performances</p>
          </Reveal>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {displayEvents.map((event: DbEvent, index: number) => {
              const { month, day } = parseEventDate(event.date);
              return (
                <Reveal key={event.id} delay={index * 120}>
                  <Card hover className="h-full">
                    <CardContent className="p-0 flex h-full overflow-hidden">
                      <div className="bg-amber-500/10 border-r border-amber-500/15 px-4 py-5 flex flex-col items-center justify-center min-w-[64px] shrink-0">
                        <span className="text-[10px] font-semibold tracking-widest uppercase text-amber-500 mb-1">
                          {month}
                        </span>
                        <span className="font-display text-3xl font-black text-white leading-none">{day}</span>
                      </div>
                      <div className="p-5 min-w-0 flex-1">
                        <h3 className="text-base font-semibold text-white mb-2 leading-snug">{event.title}</h3>
                        {event.venue && (
                          <div className="flex items-start gap-1.5 text-zinc-400 mb-2">
                            <MapPin className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-amber-500/70" />
                            <div className="text-sm">
                              <span className="font-medium text-zinc-300">{event.venue}</span>
                              {event.address && <p>{event.address}</p>}
                            </div>
                          </div>
                        )}
                        {event.time && event.time.toLowerCase() !== 'all day' && (
                          <span className="inline-block text-[11px] font-medium tracking-wide text-amber-500 bg-amber-500/10 rounded px-2 py-0.5">
                            {event.time}
                          </span>
                        )}
                        <EventActions event={event} className="mt-3" />
                      </div>
                    </CardContent>
                  </Card>
                </Reveal>
              );
            })}
          </div>

          <Reveal className="text-center mt-8">
            <Link href="/schedule" className={buttonClasses({ variant: 'secondary', className: 'gap-2' })}>
              View All Shows
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Reveal>
        </div>
      </section>

      <SoundwaveDivider className="bg-[#0a0704] pb-2" seed={23} />

      {/* Bio Teaser */}
      <section className="py-12 md:py-16 bg-[#100c07]/60 overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            <Reveal>
              <h2 className="font-display text-3xl md:text-4xl font-bold text-white mb-8">
                Book Kelso Solo or as a Duo
              </h2>
              <p className="text-xl md:text-2xl text-zinc-200 leading-relaxed mb-6">
                40 years of playing music — pop, R&B, country — and a story for every song.
              </p>
              <p className="text-zinc-400 text-lg mb-8">
                Kelso plays solo acoustic sets, or teams up with longtime friend Pat Dougherty as the Cattywampus Duo.
                Either way, he builds the setlist around your event.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href="/bio" className={buttonClasses({ variant: 'outline', className: 'gap-2' })}>
                  Learn More About Kelso
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/songs" className={buttonClasses({ variant: 'secondary', className: 'gap-2' })}>
                  See the Song List
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </Reveal>

            <Reveal className="relative mt-8 md:mt-0" delay={150}>
              {/* Record sliding up out of its sleeve */}
              <div
                aria-hidden="true"
                className="vinyl absolute top-0 left-1/2 aspect-square w-[72%] -translate-x-1/2 -translate-y-[22%] rounded-full"
              />
              <div className="relative aspect-square rounded-2xl overflow-hidden bg-zinc-800 shadow-2xl shadow-black/60">
                <Image
                  src="/images/performance-optimized.webp"
                  alt="Kelso Kelly performing live with acoustic guitar"
                  width={960}
                  height={960}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="absolute -bottom-4 -right-4 w-32 h-32 bg-amber-500/20 rounded-full blur-3xl" />
            </Reveal>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-12 md:py-16 bg-[#0a0704]">
        <Reveal className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <Equalizer className="mb-6 h-6" bars={6} />
          <h2 className="font-display text-3xl md:text-5xl font-bold italic text-white mb-6">
            Let&apos;s make your event memorable.
          </h2>
          <p className="text-zinc-400 text-lg mb-10 max-w-2xl mx-auto">
            Weddings, house concerts, backyard BBQs, corporate events, venue bookings — Kelso tailors every set to the
            moment and the crowd.
          </p>
          <Link href="/contact" className={buttonClasses({ size: 'lg', className: 'gap-2' })}>
            <Mail className="h-5 w-5" />
            Book a Show
          </Link>
        </Reveal>
      </section>
    </div>
  );
}
