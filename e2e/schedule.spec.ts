import { test, expect } from '@playwright/test';

test.describe('Schedule page', () => {
  test('lists upcoming shows and past shows separately from the seeded database', async ({ page }) => {
    await page.goto('/schedule');

    await expect(page.getByRole('heading', { name: 'Upcoming Shows' })).toBeVisible();
    await expect(page.getByText('Live at The Whiskey Barrel')).toBeVisible();
    await expect(page.getByText('Summer Concert Series')).toBeVisible();
    // Exact match: the venue name ("The Whiskey Barrel") also appears as a
    // substring of the event title heading above, which would otherwise make
    // this locator ambiguous.
    await expect(page.getByText('The Whiskey Barrel', { exact: true })).toBeVisible();

    await expect(page.getByRole('heading', { name: 'Past Shows' })).toBeVisible();
    await expect(page.getByText('New Year Show')).toBeVisible();
  });

  test('shows a ticket link for an upcoming event that has one', async ({ page }) => {
    await page.goto('/schedule');
    await expect(page.getByRole('link', { name: /Get Tickets/i }).first()).toBeVisible();
  });

  test('maps the venues and shows details for a tapped pin', async ({ page }) => {
    await page.goto('/schedule');

    await expect(page.getByRole('heading', { name: 'Where Kelso Plays' })).toBeVisible();
    // The three seeded venues are all in Old Town Fort Collins, so they share one marker.
    const marker = page.getByRole('button', { name: /^3 venues, 3 shows: / });
    await marker.scrollIntoViewIfNeeded();
    await marker.click();
    const details = page.getByRole('status');
    await expect(details).toContainText('The Whiskey Barrel');
    await expect(details).toContainText('Old Town Square');
    await expect(details).toContainText('The Aggie Theatre');
  });

  test('serves an upcoming show as a downloadable .ics file', async ({ page }) => {
    await page.goto('/schedule');
    await page.getByText('Add to calendar').first().click();
    const href = await page.getByRole('link', { name: 'Apple / Outlook (.ics)' }).first().getAttribute('href');
    expect(href).toMatch(/^\/api\/events\/\d+\/ics$/);

    const response = await page.request.get(href!);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('text/calendar; charset=utf-8');
    expect(await response.text()).toContain('SUMMARY:Live at The Whiskey Barrel');
  });
});
