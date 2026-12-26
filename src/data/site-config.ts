import { SiteConfig } from '@/types';

// No email address here on purpose: everything goes through the contact form, so scrapers can't collect one.
export const siteConfig: SiteConfig = {
  url: 'https://www.kelsokellymusic.com',
  name: 'Kelso Kelly',
  tagline: 'Northern Colorado Musician',
  description:
    'Live musician in Fort Collins, Loveland & Northern Colorado. Pop, R&B, and country for weddings, house concerts, backyard BBQs & private events. 40+ years on stage.',
  genres: ['Pop', 'Old-School R&B', 'Modern Country'],
  socialLinks: {
    facebook: 'https://www.facebook.com/kelso.kelly.2025/',
  },
};
