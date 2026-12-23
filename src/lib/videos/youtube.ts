const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);

/**
 * The video ID in any YouTube link to a single video, or null if there isn't one.
 * The YouTube upload script loads this file straight into Node, so it can't
 * import anything.
 */
export function youtubeVideoId(link: string): string | null {
  const trimmed = link.trim();
  const url = URL.parse(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (!url || !HOSTS.has(url.hostname)) return null;

  const [first, second] = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined;
  if (url.hostname === 'youtu.be') id = first;
  else if (first === 'watch') id = url.searchParams.get('v');
  else if (['shorts', 'embed', 'live', 'v'].includes(first)) id = second;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
