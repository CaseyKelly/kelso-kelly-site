'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CheckCircle, ChevronDown, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { siteConfig } from '@/data/site-config';
import { track } from '@/lib/analytics';
import { CONTACT_MAX_LENGTHS } from '@/lib/contact-limits';
import { CONTACT_ELAPSED_FIELD, CONTACT_HONEYPOT_FIELD, MIN_SUBMIT_ELAPSED_MS } from '@/lib/contact-spam';
import { cn } from '@/lib/utils';

const EVENT_TYPES = ['Wedding', 'House concert', 'Private party', 'Corporate event', 'Venue or restaurant', 'Other'];

const labelClass = 'mb-2 block text-sm font-medium text-zinc-300';
// text-base: iOS zooms the page when a focused field is under 16px.
const fieldClass =
  'min-h-12 w-full rounded-lg border border-zinc-600 bg-zinc-900 px-4 py-3 text-base text-white [color-scheme:dark] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-amber-500';

const subscribeNever = (): (() => void) => () => {};

type Status = 'idle' | 'sending' | 'sent';

/** Booking form that posts to /api/contact, with the bot-check fields it expects. */
export function ContactForm({ defaultMessage }: { defaultMessage?: string }): React.JSX.Element {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  // False in the server HTML. Submitting before hydration would put the details in the URL and send nothing.
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false
  );
  const mountedAt = useRef(0);
  const sentHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    mountedAt.current = performance.now();
  }, []);

  // The submit button is gone by then, so give keyboard and screen reader users somewhere to land.
  useEffect(() => {
    if (status === 'sent') sentHeading.current?.focus();
  }, [status]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setStatus('sending');
    setError(null);

    // The API silently drops anything faster than this, so a quick (autofilled) visitor waits instead of losing it.
    const tooSoonBy = MIN_SUBMIT_ELAPSED_MS - (performance.now() - mountedAt.current);
    if (tooSoonBy > 0) await new Promise((resolve) => setTimeout(resolve, tooSoonBy + 50));

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, [CONTACT_ELAPSED_FIELD]: performance.now() - mountedAt.current }),
      });
      const result: { success?: boolean } = await response.json().catch(() => ({}));
      if (response.ok && result.success) {
        setStatus('sent');
        track('booking_request_sent', {
          event_type: String(fields.eventType || 'Not given'),
          song_request: defaultMessage !== undefined,
        });
        return;
      }
      if (response.status === 429) {
        setError('There have been too many attempts. Please try again in an hour.');
      } else if (response.status === 400) {
        setError('Your message didn’t send. Please check your name, email and message, then try again.');
      } else {
        setError('Your message didn’t send because of a problem on our end. Please try again later.');
      }
    } catch {
      setError('Your message didn’t send. Please check your connection and try again.');
    }
    setStatus('idle');
  }

  if (status === 'sent') {
    return (
      <div className="py-8 text-center">
        <CheckCircle className="mx-auto mb-4 h-12 w-12 text-amber-500" aria-hidden="true" />
        <h2
          ref={sentHeading}
          tabIndex={-1}
          className="mb-3 font-display text-2xl font-bold text-white focus:outline-none"
        >
          Message sent
        </h2>
        <p className="text-zinc-400">Thanks for reaching out! Kelso will reply to you by email.</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <p className="text-sm text-zinc-400">Fields marked * are required.</p>

      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <label htmlFor="name" className={labelClass}>
            Your name *
          </label>
          <input
            id="name"
            name="name"
            required
            maxLength={CONTACT_MAX_LENGTHS.name}
            autoComplete="name"
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="email" className={labelClass}>
            Email address *
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            maxLength={CONTACT_MAX_LENGTHS.email}
            autoComplete="email"
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="eventType" className={labelClass}>
            Event type
          </label>
          <div className="relative">
            <select id="eventType" name="eventType" defaultValue="" className={cn(fieldClass, 'appearance-none pr-12')}>
              <option value="">Choose one</option>
              {EVENT_TYPES.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
          </div>
        </div>
        <div>
          <label htmlFor="date" className={labelClass}>
            Event date
          </label>
          <input id="date" name="date" type="date" className={fieldClass} />
        </div>
      </div>

      <div>
        <label htmlFor="message" className={labelClass}>
          Message *
        </label>
        <textarea
          id="message"
          name="message"
          required
          rows={5}
          defaultValue={defaultMessage}
          maxLength={CONTACT_MAX_LENGTHS.message}
          aria-describedby="message-hint"
          className={fieldClass}
        />
        <p id="message-hint" className="mt-2 text-sm text-zinc-400">
          Where it is and how many guests you expect are a good start.
        </p>
      </div>

      {/* Honeypot: people never see it, bots fill it in (see contact-spam.ts) */}
      <div aria-hidden="true" className="absolute -left-[9999px]">
        <label htmlFor={CONTACT_HONEYPOT_FIELD}>Website</label>
        <input id={CONTACT_HONEYPOT_FIELD} name={CONTACT_HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" />
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/50 bg-red-500/10 p-4 text-sm text-red-200">
          {error} You can also reach Kelso on{' '}
          <a href={siteConfig.socialLinks.facebook} target="_blank" rel="noopener noreferrer" className="underline">
            Facebook
          </a>
          .
        </p>
      )}

      <Button type="submit" size="lg" className="w-full gap-2" disabled={!hydrated || status === 'sending'}>
        <Send className="h-5 w-5" aria-hidden="true" />
        {status === 'sending' ? 'Sending…' : 'Send Message'}
      </Button>
    </form>
  );
}
