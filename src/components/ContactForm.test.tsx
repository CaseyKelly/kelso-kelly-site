// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { track } from '@/lib/analytics';
import { detectBot } from '@/lib/contact-spam';
import { ContactForm } from './ContactForm';

vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));

const mockFetch = vi.fn();
let now = 1_000_000;

beforeEach(() => {
  mockFetch.mockReset();
  vi.mocked(track).mockReset();
  vi.stubGlobal('fetch', mockFetch);
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function fillAndSubmit(elapsedMs = 20_000): void {
  render(<ContactForm />);
  fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: 'Jane Doe' } });
  fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'jane@example.com' } });
  fireEvent.change(screen.getByLabelText(/event type/i), { target: { value: 'Wedding' } });
  fireEvent.change(screen.getByLabelText(/event date/i), { target: { value: '2027-06-12' } });
  fireEvent.change(screen.getByLabelText(/message/i), { target: { value: 'Are you free?' } });
  now += elapsedMs;
  fireEvent.submit(screen.getByRole('button', { name: 'Send Message' }).closest('form')!);
}

describe('ContactForm', () => {
  it('posts the details in a shape the bot check accepts, then confirms', async () => {
    mockFetch.mockResolvedValue(Response.json({ success: true }));
    fillAndSubmit();

    const heading = await screen.findByRole('heading', { name: 'Message sent' });
    // Focus moves in an effect, which can run after the heading appears
    await waitFor(() => expect(heading).toHaveFocus());
    const [url, init] = mockFetch.mock.calls[0];
    const body = JSON.parse(init.body);
    expect(url).toBe('/api/contact');
    expect(body).toEqual({
      name: 'Jane Doe',
      email: 'jane@example.com',
      eventType: 'Wedding',
      date: '2027-06-12',
      message: 'Are you free?',
      website: '',
      formElapsedMs: 20_000,
    });
    expect(detectBot(body)).toBeNull();
    // Nothing the visitor typed goes to analytics
    expect(vi.mocked(track).mock.calls).toEqual([
      ['booking_request_sent', { event_type: 'Wedding', song_request: false }],
    ]);
  });

  it('keeps what was typed and offers another way to reach Kelso when sending fails', async () => {
    mockFetch.mockResolvedValue(new Response('{}', { status: 500 }));
    fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent(/problem on our end/);
    expect(screen.getByRole('link', { name: 'Facebook' })).toBeInTheDocument();
    expect(screen.getByLabelText(/message/i)).toHaveValue('Are you free?');
    expect(screen.getByRole('button', { name: 'Send Message' })).toBeEnabled();
    expect(track).not.toHaveBeenCalled();
  });

  it('holds a very fast submission until the bot check will accept it', async () => {
    mockFetch.mockResolvedValue(Response.json({ success: true }));
    vi.spyOn(globalThis, 'setTimeout').mockImplementationOnce((callback, ms) => {
      now += ms ?? 0;
      queueMicrotask(callback as () => void);
      return 0 as unknown as ReturnType<typeof setTimeout>;
    });
    fillAndSubmit(500);

    await screen.findByRole('heading', { name: 'Message sent' });
    expect(detectBot(JSON.parse(mockFetch.mock.calls[0][1].body))).toBeNull();
  });

  it('does not claim success for a 200 that is not from the API', async () => {
    mockFetch.mockResolvedValue(new Response('<html>Log in to Wi-Fi</html>', { status: 200 }));
    fillAndSubmit();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('cannot be submitted before hydration', () => {
    expect(renderToString(<ContactForm />)).toMatch(/<button[^>]* disabled=""/);
  });

  it('asks to check the details when the API rejects them', async () => {
    mockFetch.mockResolvedValue(new Response('{}', { status: 400 }));
    fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent(/check your name, email and message/);
  });

  it('explains the hourly limit', async () => {
    mockFetch.mockResolvedValue(new Response('{}', { status: 429 }));
    fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent(/try again in an hour/);
  });

  it('shows an error when the request never gets through', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));
    fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent(/check your connection/);
  });
});
