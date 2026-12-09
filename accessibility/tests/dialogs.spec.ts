import { expect, test } from '@playwright/test';
import { expectNoAccessibilityViolations } from './a11y';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Bateman Fit/i })).toBeVisible();
});

test('Settings dialog and its controls meet WCAG 2.2 AA', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Workspace & Histogram Settings' });
  await expect(dialog).toBeVisible();
  await expectNoAccessibilityViolations(page, 'Settings dialog', { within: dialog });
  await dialog.getByRole('button', { name: 'Close settings' }).click();
  await expect(dialog).toHaveCount(0);
});

test('About dialog meets WCAG 2.2 AA', async ({ page }) => {
  await page.getByRole('button', { name: 'About' }).click();
  const dialog = page.getByRole('dialog', { name: /About Bateman Fit/i });
  await expect(dialog).toBeVisible();
  await expectNoAccessibilityViolations(page, 'About dialog', { within: dialog });
});

test('Export dialog controls meet WCAG 2.2 AA', async ({ page }) => {
  await page.getByRole('button', { name: 'Export Results...' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export Scientific Data & Configuration' });
  await expect(dialog).toBeVisible();
  await expectNoAccessibilityViolations(page, 'Export dialog', { within: dialog });
});
