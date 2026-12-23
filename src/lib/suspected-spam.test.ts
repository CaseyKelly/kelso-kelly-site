import { describe, it, expect } from 'vitest';
import { suspectedSpamReason, withoutLinks } from './suspected-spam';

const reason = (message: string, name = 'Jane Doe'): string | null => suspectedSpamReason({ name, message });

describe('suspectedSpamReason', () => {
  it.each([
    'Are you free June 12 for our wedding in Loveland? About 80 guests.',
    'I found your website and loved the videos! What do you charge for a backyard BBQ?',
    'We are hosting a casino night fundraiser. Venue: https://example.com/venue',
    'It would be great to project the lyrics behind you. Is there an app for requests?',
    '¿Está disponible para una boda en junio? Seríamos unas cincuenta personas.',
    '🎸🎸🎸',
    'Venue: https://thebarn.example/weddings and our wedding site https://zola.example/jane-tom',
    'I work at a web design studio and we want live music for our company party.',
    'Our crypto startup is hosting a launch party in Boulder.',
    'The bride is Seo Yeon and the groom is Tom.',
    'We found you ranking on Google and would love to book you.',
    'We just launched our app and want live music for the team party.',
    'Reply to jane.co@example.com, sam@example.com or tom@example.com',
  ])('leaves a real enquiry alone: %s', (message) => {
    expect(reason(message)).toBeNull();
  });

  it.each([
    'We can improve your SEO and get you more traffic.',
    'Any upcoming website project? We build affordable sites.',
    'Do you have an app idea? Our team can build it.',
    'We will put you on the first page of Google.',
    'https://a.example,https://b.example,https://c.example',
    'one-deal.com two-deal.net/offer bit.ly/abc123',
    'We can get you to page one of Google.',
    'Be at the top of Google search results.',
    'Rank #1 on Google in 30 days',
    'I can redesign your website for less.',
    'We build websites for musicians starting at $299',
    'Affordable website\ndevelopment and website  design',
    'Need S.E.O help?',
    'Get 10k Instagram followers',
    'Fast business loans, no credit check',
    'Buy now [url=http://spam.example]here[/url]',
    'Click <a href="http://spam.example">here</a>',
    'Предлагаем услуги по продвижению сайтов',
  ])('suspects: %s', (message) => {
    expect(reason(message)).not.toBeNull();
  });

  it('suspects a link in the name every time it is asked', () => {
    expect(reason('Hello', 'Win at www.spam.example')).toMatch(/name/);
    expect(reason('Hello', 'Win at www.spam.example')).toMatch(/name/);
  });

  it('stays fast on the longest message the form accepts', () => {
    const start = performance.now();
    reason('a'.repeat(5000));
    reason('www.'.repeat(1250));
    reason('a.'.repeat(2500));
    reason('build '.repeat(800));
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe('withoutLinks', () => {
  it('catches links without https or www, and keeps email addresses', () => {
    expect(
      withoutLinks('bit.ly/abc123 spam.example.com/offer www2.evil.com jane.co@gmail.com jane@www.example.org')
    ).toBe('[link removed] [link removed] [link removed] jane.co@gmail.com jane@www.example.org');
  });

  it('replaces web links and leaves the rest', () => {
    expect(withoutLinks('Go to https://spam.example/x?y=1 or www.spam.example now')).toBe(
      'Go to [link removed] or [link removed] now'
    );
  });
});
