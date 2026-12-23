import { test, expect } from '@playwright/test';

test.describe('Home page', () => {
  test('renders the hero, featured video, and upcoming shows from the seeded database', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: /Kelso/ }).first()).toBeVisible();

    // Featured video section (first video by order_index in db/test-seed.sql)
    await expect(page.getByRole('heading', { name: 'Watch Kelso Perform' })).toBeVisible();
    await expect(page.locator('iframe[src*="dQw4w9WgXcQ"]')).toBeVisible();

    // Upcoming shows section, seeded events
    await expect(page.getByRole('heading', { name: 'Upcoming Shows' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Live at The Whiskey Barrel' })).toBeVisible();
    await expect(page.getByText('7:00 PM – 9:00 PM', { exact: true })).toBeVisible();
    await expect(page.getByText('123 Main St, Fort Collins, CO')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Summer Concert Series' })).toBeVisible();

    // Past event should not appear on the home page
    await expect(page.getByText('New Year Show')).toHaveCount(0);
  });

  test('counts down to the next show and offers calendar and directions links', async ({ page }) => {
    await page.goto('/');

    const countdown = page.getByRole('link', { name: /Next show in .*Live at The Whiskey Barrel/ });
    await expect(countdown).toBeVisible();
    await expect(countdown).toHaveAttribute('href', /^\/schedule#show-\d+$/);
    await expect(countdown).toContainText('7:00 PM');
    await expect(countdown).not.toContainText('9:00 PM');
    // The clock fills in after hydration, without seconds while the show is days away
    await expect(countdown).toContainText(/Next show in \d+d \d{2}h \d{2}m Live at/);

    await page.getByText('Add to calendar').first().click();
    await expect(page.getByRole('link', { name: 'Google Calendar' }).first()).toHaveAttribute(
      'href',
      /calendar\.google\.com\/calendar\/render/
    );
    await expect(page.getByRole('link', { name: 'Directions' }).first()).toHaveAttribute(
      'href',
      /google\.com\/maps\/dir/
    );
  });

  test('links to the schedule, song list and contact pages', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'See Schedule' }).click();
    await expect(page).toHaveURL(/\/schedule$/);

    await page.goto('/');
    await page.getByRole('link', { name: 'See the Song List' }).click();
    await expect(page).toHaveURL(/\/songs$/);

    await page.goto('/');
    await page.getByRole('main').getByRole('link', { name: 'Book a Show' }).last().click();
    await expect(page).toHaveURL(/\/contact$/);
  });
});
