import { test, expect } from '@playwright/test';
import { checkA11y } from './utils/accessibility';
import { clearYjsIdbOnFirstLoad } from './utils/storage';

// Clear any stale Yjs IndexedDB before the app first boots so the
// `addInitScript` localStorage seeds below hydrate the Yjs doc instead of
// being shadowed by IDB left over from a prior test in the same worker.
test.beforeEach(async ({ page }) => {
  await clearYjsIdbOnFirstLoad(page);
});

async function disableTours(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    localStorage.setItem('bonnie-wee-plot-tours', JSON.stringify({ disabled: true, completed: [], dismissed: [], pageVisits: {} }));
  });
}

// Helper to skip onboarding by marking setup as complete
async function skipOnboarding(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem('allotment-unified-data', JSON.stringify({
      meta: { setupCompleted: true },
      layout: { areas: [] },
      seasons: [],
      currentYear: new Date().getFullYear(),
      varieties: []
    }))
    localStorage.setItem('bonnie-wee-plot-tours', JSON.stringify({ disabled: true, completed: [], dismissed: [], pageVisits: {} }))
  })
}


test.describe('Homepage and Navigation', () => {
  test('should display the homepage with correct content', async ({ page }) => {
    await skipOnboarding(page)
    await page.goto('/');

    await expect(page).toHaveTitle(/Bonnie Wee Plot/);
    await expect(page.getByRole('heading', { name: /Today/i })).toBeVisible();
  });

  test('should be responsive on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await disableTours(page);

    // Check that Today heading is still visible on mobile
    await expect(page.getByRole('heading', { name: /Today/i })).toBeVisible();
  });

  test('should have proper meta tags', async ({ page }) => {
    await page.goto('/');
    await disableTours(page);

    // Check that the page has proper meta tags
    const title = await page.title();
    expect(title).toContain('Bonnie Wee Plot');

    // Check for viewport meta tag (important for mobile)
    const viewportTag = await page.locator('meta[name="viewport"]').getAttribute('content');
    expect(viewportTag).toContain('width=device-width');
  });

  test('should load without JavaScript errors', async ({ page }) => {
    const errors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await page.goto('/');
    await disableTours(page);

    // Wait for any potential JavaScript to execute
    await page.waitForLoadState('networkidle');

    // Check that there are no critical JavaScript errors
    // Filter out expected/non-critical errors
    const criticalErrors = errors.filter(error =>
      !error.includes('favicon') &&
      !error.includes('404') &&
      !error.includes('net::ERR_ABORTED') &&
      !error.includes('GeolocationPositionError') // Expected when geolocation is unavailable/denied
    );

    if (criticalErrors.length > 0) console.log('Critical errors found:', JSON.stringify(criticalErrors));
    expect(criticalErrors).toHaveLength(0);
  });

  test('should have no critical accessibility violations', async ({ page }) => {
    await page.goto('/');
    await disableTours(page);
    await checkA11y(page);
  });
});

test.describe('Section navigation', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page)
  })

  test('desktop: sections in the header, their pages as tabs', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');

    const header = page.locator('header').first();
    await header.getByRole('link', { name: 'Plot', exact: true }).click();
    await expect(page).toHaveURL(/allotment/);

    await page.getByRole('link', { name: 'Compost', exact: true }).click();
    await expect(page).toHaveURL(/compost/);
  });

  test('This Month sits with Today', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'This Month', exact: true }).click();
    await expect(page).toHaveURL(/this-month/);
  });

  test('phone: all four sections and settings are one tap away', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');

    const sections = page.getByRole('navigation', { name: 'Sections' }).filter({ visible: true });
    for (const name of ['Today', 'Plot', 'Log', 'Guide']) {
      await expect(sections.getByRole('link', { name, exact: true })).toBeInViewport();
    }
    await sections.getByRole('link', { name: 'Guide', exact: true }).click();
    await expect(page).toHaveURL(/plants/);

    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/settings/);
  });
});
