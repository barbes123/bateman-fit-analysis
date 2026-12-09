import { expect, test } from '@playwright/test';
import { expectNoAccessibilityViolations } from './a11y';

test('Plotly chart output is present and meets WCAG 2.2 AA', async ({ page }) => {
  await page.goto('/');
  const chart = page.locator('.js-plotly-plot').first();
  await expect(chart).toBeVisible();
  await expectNoAccessibilityViolations(page, 'Plotly fit chart', { within: chart });
});

test('Plotly map chart output meets WCAG 2.2 AA', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Map' }).click();
  const chart = page.locator('.js-plotly-plot').first();
  await expect(chart).toBeVisible();
  await expectNoAccessibilityViolations(page, 'Plotly map chart', { within: chart });
});
