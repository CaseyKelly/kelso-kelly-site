import { Metadata } from 'next';
import { songs } from '@/data/songs';
import SongsClient from './SongsClient';

export const metadata: Metadata = {
  title: 'Song List',
  description:
    'Kelso Kelly Solo / Cattywampus Duo song list — the three sets plus the full repertoire by decade and category: country, R&B / soul, soft rock, pop, rock, yacht rock, and folk rock.',
  alternates: { canonical: '/songs' },
};

export default function SongsPage() {
  return <SongsClient songs={songs} />;
}
