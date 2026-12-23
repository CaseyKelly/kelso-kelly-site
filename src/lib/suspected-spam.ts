/**
 * Spots contact form messages that read like spam. Bots are dropped before
 * this (see contact-spam.ts), so these come from people or from bots good
 * enough to pass. They're marked and still sent, never dropped, so a wrong
 * guess can't lose a booking. FantasyPhish marks its inbound mail the same way.
 */

/** Gmail filters match this, so don't reword it. */
export const SUSPECTED_SPAM_PREFIX = '[Suspected spam]';

// Web addresses, with or without https:// or www. The lookarounds leave email
// addresses alone and keep long runs of letters from being rescanned.
const LINK =
  /(?<![@\w.-])(?:[a-z]+:\/\/[^\s<>,]+|www\.[^\s<>,]+|(?:[\w-]+\.)+(?:com|net|org|info|biz|io|co|ly|me|us|app|dev|site|online|shop|store|top|xyz|ru|cn)(?![\w@-])(?:\/[^\s<>,]*)?)/gi;

/** Couples often send a venue page and a wedding site, so a couple of links is normal. */
const MAX_LINKS = 2;

const LINK_MARKUP = /<a\s|\[url[=\]]|\[link[=\]]/i;

// Things people sell to site owners. Each needs enough words to mean a pitch:
// "crypto" or "web design" alone could be where the customer works.
// A space matches any run of whitespace, and " ?" matches any or none.
const PITCH_PHRASES = [
  'seo (?:services?|experts?|agency|audit|packages?|strategy)',
  'back ?links?',
  'guest posts?',
  'search engine (?:optimi[sz]ation|rankings?)',
  '(?:first page|page one|page 1|top|rank(?:ing|ed)? (?:#? ?\\d+|higher|better)) (?:of|on|in) google',
  '(?:re)?(?:design|build|develop)(?:ing)? (?:\\w+ )?(?:web ?sites?|(?:mobile )?apps?)',
  'web ?site (?:re)?(?:design|designing|development|developers?|traffic|project)',
  'web (?:design|development) (?:services?|packages?|project)',
  '(?:mobile )?app (?:development|developers?|ideas?|projects?|plans?)',
  'lead generation',
  '(?:instagram|facebook|tiktok) followers',
  '(?:business|payday) loans?',
  '(?:crypto(?:currency)?|bitcoin|forex) (?:trading|invest\\w*|profits?)',
  'viagra',
  'cialis',
];
const SALES_PITCH = new RegExp(
  `\\b(?:${PITCH_PHRASES.join('|').replaceAll(' ?', '\\s*').replaceAll(' ', '\\s+')})\\b`,
  'i'
);
// Capitals only, because Seo is also a name.
const SEO = /\bSEO\b|\bS\.E\.O\b/;

interface ContactMessage {
  name: string;
  message: string;
}

/** Why a message is suspected spam, or null to send it as normal. */
export function suspectedSpamReason({ name, message }: ContactMessage): string | null {
  if (name.search(LINK) !== -1) return 'There’s a link in the name';
  if (LINK_MARKUP.test(message)) return 'It has link code in it';
  if ((message.match(LINK) ?? []).length > MAX_LINKS) return `It has more than ${MAX_LINKS} links`;

  const pitch = (message.match(SEO) ?? message.match(SALES_PITCH))?.[0];
  if (pitch) return `It mentions “${pitch.replace(/\s+/g, ' ')}”`;

  const letters = message.match(/\p{L}/gu) ?? [];
  const latin = message.match(/\p{Script=Latin}/gu) ?? [];
  if (letters.length > 0 && latin.length < letters.length / 2) return 'It’s mostly not in the Latin alphabet';

  return null;
}

export function withoutLinks(text: string): string {
  return text.replace(LINK, '[link removed]');
}
