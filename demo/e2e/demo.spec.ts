import { expect, test } from '@playwright/test';

test('loads cleanly, self-contained, with a build stamp and provenance', async ({ page, baseURL }) => {
  const errors: string[] = [];
  const foreign: string[] = [];
  const origin = new URL(baseURL ?? '').origin;
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('requestfailed', (request) => errors.push(`request failed: ${request.url()}`));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== origin) foreign.push(request.url());
  });

  await page.goto('./');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('footer')).toContainText(/commit [0-9a-f]{7}/);
  await expect(page.locator('footer')).toContainText('License');

  const version = await (await page.request.get('./version.json')).json();
  expect(version.commit).toMatch(/^[0-9a-f]{40}$/);

  await expect(page.locator('body')).not.toContainText('TODO');
  expect(errors, 'console errors and failed requests').toEqual([]);
  expect(foreign, 'requests to other origins').toEqual([]);
});

test('core feature works on the real data', async ({ page }) => {
  await page.goto('./');
  await page.waitForSelector('body[data-ready=true]');

  // Headline numbers produced by the C++ engine over 16 real photographs.
  const summary = page.getByTestId('summary');
  await expect(summary).toContainText('1,860 / 2,690');
  await expect(summary).toContainText('0.26 mm');
  await expect(summary).toContainText('0.33 mm');
  await expect(summary).toContainText('100.0%');

  // Photo 0, seeded pair (corners 0 and 21): measured, with an interval that covers the printed truth.
  await page.selectOption('#photo', '0');
  const result = page.getByTestId('result');
  await expect(result).toContainText('211.1 mm');
  await expect(result).toContainText('211.05 mm');
  await expect(result).toContainText('[208.7, 213.6]');
  await expect(page.getByTestId('verdict')).toContainText('interval covers truth');

  // Without the coplanarity attestation the dimension is withheld.
  await page.uncheck('#attest');
  await expect(page.getByTestId('verdict')).toContainText('coplanarity_not_attested');
  await page.check('#attest');

  // The default gate withholds this photo on calibration residual.
  await page.locator('label', { hasText: 'Default gate (0.35' }).click();
  await expect(page.getByTestId('verdict')).toContainText('calibration_residual');
  await page.locator('label', { hasText: 'Real-photo gate' }).click();

  // Photo 2 (only 8 markers visible) is withheld under the real-photo gate.
  await page.selectOption('#photo', '2');
  await expect(page.getByTestId('verdict')).toContainText('withheld: calibration_residual');

  // Failure gallery from the synthetic fixtures.
  const gallery = page.getByTestId('gallery');
  await expect(gallery.locator('figure')).toHaveCount(16);
  await expect(gallery).toContainText('markers_ill_spread');
  await expect(gallery).toContainText('60.0 mm [59.2, 60.8]');

  // 3D view (WebGL) or its 2D plan fallback is shown.
  const mode = await page.locator('#app').getAttribute('data-render');
  expect(['webgl', '2d']).toContain(mode);
  await expect(page.locator(mode === 'webgl' ? '#scene' : '.plan-box svg')).toBeVisible();
});

test('usable at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(1);
});

test('still renders when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });
  });
  await page.goto('./');
  await expect(page.locator('h1')).toBeVisible();
  await page.getByRole('button', { name: /theme/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', /^(light|dark)$/);
});
