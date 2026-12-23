import { test, expect } from '@playwright/test';

test.describe('Contact page', () => {
  test('sends a booking request from the form', async ({ page }) => {
    // Stubbed so the run never sends a real email.
    let body: Record<string, unknown> = {};
    await page.route('**/api/contact', async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({ json: { success: true } });
    });

    await page.goto('/contact');
    await page.getByLabel('Your name').fill('Jane Doe');
    await page.getByLabel('Email address').fill('jane@example.com');
    await page.getByLabel('Event type').selectOption('Wedding');
    await page.getByLabel('Message').fill('Are you free in June?');
    await page.getByRole('button', { name: 'Send Message' }).click();

    await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();
    expect(body).toMatchObject({ name: 'Jane Doe', eventType: 'Wedding', website: '' });
    expect(body.formElapsedMs).toEqual(expect.any(Number));
  });

  test('starts the message with the song picked on the song list', async ({ page }) => {
    await page.goto('/songs');
    await page.getByRole('button', { name: 'Spin the jukebox' }).first().click();
    await page.getByRole('link', { name: 'Request this song' }).click();
    await expect(page.getByLabel('Message')).toHaveValue(/^I’d love to hear “.+” \(.+\) at your next show!$/);
  });

  test('no page gives scrapers an email address', async ({ request }) => {
    for (const path of ['/', '/bio', '/schedule', '/media', '/songs', '/contact']) {
      const response = await request.get(path);
      expect(response.ok(), path).toBe(true);
      expect(await response.text(), path).not.toMatch(/mailto:|[\w.+-]+@[\w-]+\.(?:com|net|org)\b/i);
    }
  });
});
