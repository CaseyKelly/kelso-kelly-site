import { Metadata } from 'next';
import { MapPin, Music } from 'lucide-react';
import { ContactForm } from '@/components/ContactForm';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Card, CardContent } from '@/components/ui/Card';
import { songs } from '@/data/songs';

export const metadata: Metadata = {
  title: 'Book Kelso Kelly',
  description:
    'Book Kelso Kelly for your wedding, house concert, backyard BBQ, or private event in Fort Collins, Loveland, Greeley, and across Northern Colorado.',
  alternates: { canonical: '/contact' },
};

interface ContactPageProps {
  searchParams: Promise<{ song?: string | string[] }>;
}

export default async function ContactPage({ searchParams }: ContactPageProps): Promise<React.JSX.Element> {
  // Set by the song list's "Request this song" link.
  const { song: songNumber } = await searchParams;
  const song = songs.find(({ number }) => String(number) === songNumber);

  return (
    <div className="min-h-screen py-16 md:py-24">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeader
          title="Get in Touch"
          subtitle="Interested in booking Kelso for your event? Tell him about it here."
        />

        <Card>
          <CardContent className="p-6 sm:p-8">
            <ContactForm
              defaultMessage={song && `I’d love to hear “${song.title}” (${song.artist}) at your next show!`}
            />
          </CardContent>
        </Card>

        <div className="mt-8 grid gap-4 md:grid-cols-2 md:gap-8">
          <Card>
            <CardContent className="p-6 text-center">
              <div className="w-12 h-12 bg-amber-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                <MapPin className="h-6 w-6 text-amber-500" />
              </div>
              <h3 className="font-semibold text-white mb-2">Location</h3>
              <p className="text-zinc-400 text-sm">Northern Colorado</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6 text-center">
              <div className="w-12 h-12 bg-amber-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                <Music className="h-6 w-6 text-amber-500" />
              </div>
              <h3 className="font-semibold text-white mb-2">Available For</h3>
              <p className="text-zinc-400 text-sm">Venues, Weddings, House Concerts, Backyard BBQs & More</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
