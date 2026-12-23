import { describe, expect, it } from 'vitest';
import { youtubeVideoId } from './youtube';

const ID = 'P-Pj5waqN_U';

describe('youtubeVideoId', () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com/watch?app=desktop&v=${ID}&t=30s`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}&list=abc`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=share&t=30`,
    `https://www.youtube.com/shorts/${ID}?feature=share`,
    `https://www.youtube.com/live/${ID}`,
    `https://www.youtube.com/embed/${ID}?rel=0`,
    `https://www.youtube.com/v/${ID}`,
    `http://youtube.com/watch?v=${ID}`,
    `youtube.com/watch?v=${ID}`,
    `  https://youtu.be/${ID}/ `,
  ])('reads %s', (link) => {
    expect(youtubeVideoId(link)).toBe(ID);
  });

  it.each([
    '',
    'coming soon',
    'https://vimeo.com/123456789',
    'https://www.youtube.com/',
    'https://www.youtube.com/@kelsokelly',
    'https://www.youtube.com/playlist?list=PL1234567890',
    'https://youtu.be/tooshort',
    `https://youtu.be/${ID}extra`,
    `https://youtube.com.example.com/watch?v=${ID}`,
    `https://example.com/?u=youtube.com/watch?v=${ID}`,
  ])('finds no video in "%s"', (link) => {
    expect(youtubeVideoId(link)).toBeNull();
  });
});
