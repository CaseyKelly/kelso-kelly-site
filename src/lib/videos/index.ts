import { sql, type DbVideo } from '@/lib/db';
import { youtubeVideoId } from './youtube';

/** A video ready to embed */
export interface Video {
  id: number;
  title: string;
  description: string | null;
  youtubeId: string;
}

/** Videos in the order of the Videos sheet. The first is the featured one. */
export async function getVideos(): Promise<Video[]> {
  const rows = (await sql`SELECT * FROM videos ORDER BY order_index, id`) as DbVideo[];
  return rows.flatMap(({ id, title, description, youtube_url }) => {
    const youtubeId = youtubeVideoId(youtube_url);
    return youtubeId ? { id, title, description, youtubeId } : [];
  });
}
