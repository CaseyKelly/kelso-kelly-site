export type SongDecade = '1960s' | '1970s' | '1980s' | '1990s' | '2000s' | '2010s' | '2020s' | 'Traditional';

export type SongCategory =
  'Country' | 'R&B / Soul' | 'Soft Rock' | 'Pop' | 'Rock' | 'Yacht Rock' | 'Folk Rock' | "Children's";

export interface Song {
  /** Song number from the performance list; also the stable id. */
  number: number;
  title: string;
  artist: string;
  /** Decade of the reference recording's first release. */
  decade: SongDecade;
  /** One broad listening category per song. */
  category: SongCategory;
  /** Which of the three sets the song is played in, if any. */
  set?: 1 | 2 | 3;
}

export interface SiteConfig {
  /** The address visitors see, with no trailing slash */
  url: string;
  name: string;
  tagline: string;
  description: string;
  genres: string[];
  socialLinks: {
    facebook?: string;
    instagram?: string;
    youtube?: string;
    spotify?: string;
  };
}
