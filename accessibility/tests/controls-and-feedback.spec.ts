import { expect, test } from '@playwright/test';
import { scanMainView } from './a11y';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Bateman Fit/i })).toBeVisible();
});

test('forms, inputs, buttons, and interactive controls meet WCAG 2.2 AA', async ({ page }) => {
  await expect(page.getByLabel('Rebin factor:')).toBeVisible();
  await expect(page.getByLabel('X-axis units:')).toBeVisible();
  await expect(page.getByLabel('Bin width:')).toBeVisible();
  await expect(page.getByLabel('Use fit range')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fit', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Fit', exact: true }).focus();
  await expect(page.getByRole('button', { name: 'Fit', exact: true })).toBeFocused();
  await scanMainView(page, 'Forms and interactive controls');
});

test('inline validation and status messages meet WCAG 2.2 AA', async ({ page }) => {
  const binWidth = page.getByLabel('Bin width:', { exact: true });
  await binWidth.fill('0');
  await expect(page.getByText('Bin width must be a positive number (> 0).')).toBeVisible();
  await scanMainView(page, 'Bin width validation error');

  await binWidth.fill('1');
  await expect(page.getByText('Bin width must be a positive number (> 0).')).toHaveCount(0);
  await expect(page.locator('[aria-live]')).toHaveCount(1);
  await scanMainView(page, 'Application status and notification regions');
});
