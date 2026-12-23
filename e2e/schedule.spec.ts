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

  test('reveals older past shows on request', async ({ page }) => {
    await page.goto('/schedule');
    await expect(page.getByRole('heading', { name: 'Older Show 4' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Older Show 5' })).toHaveCount(0);

    const showMore = page.getByRole('button', { name: 'Show more past shows' });
    await showMore.click();
    await expect(page.getByRole('heading', { name: 'Older Show 6' })).toBeVisible();
    await expect(showMore).toHaveCount(0);
  });

  test('shows when a show ends, or only its start if the end is unknown', async ({ page }) => {
    await page.goto('/schedule');
    await expect(page.getByText('7:00 PM – 9:00 PM', { exact: true })).toBeVisible();
    await expect(page.getByText('6:30 PM', { exact: true })).toBeVisible();
  });

  test('shows a ticket link for an upcoming event that has one', async ({ page }) => {
    await page.goto('/schedule');
    await expect(page.getByRole('link', { name: /Get Tickets/i }).first()).toBeVisible();
  });

  test('tells search engines when an upcoming show starts and ends in Mountain Time', async ({ page }) => {
    await page.goto('/schedule');
    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const list = blocks.map((block) => JSON.parse(block)).find((data) => data['@type'] === 'ItemList');
    expect(list.itemListElement[0].item).toMatchObject({
      name: 'Live at The Whiskey Barrel',
      startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T19:00:00-0[67]:00$/),
      endDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T21:00:00-0[67]:00$/),
    });
    // No real end time, so no guess
    expect(list.itemListElement[1].item).not.toHaveProperty('endDate');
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
