import { expect, test } from '@playwright/test';
import { scanMainView } from './a11y';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Bateman Fit/i })).toBeVisible();
});

test('default application view and each single-analysis view meet WCAG 2.2 AA', async ({ page }) => {
  await scanMainView(page, 'Single analysis: Fit Plot');

  for (const view of ['Components', 'Data', 'Residuals', 'Covariance', 'Correlation']) {
    await page.getByRole('tab', { name: view }).click();
    await scanMainView(page, `Single analysis: ${view}`);
  }
});

test('Drain and Map navigation views meet WCAG 2.2 AA', async ({ page }) => {
  await page.getByRole('button', { name: 'Drain' }).click();
  await scanMainView(page, 'Drain: Histogram');
  await page.getByRole('tab', { name: 'Data' }).click();
  await scanMainView(page, 'Drain: Data');

  await page.getByRole('button', { name: 'Map' }).click();
  for (const view of ['3D Map', 'Slice Fit', 'Yield Profile', 'χ² Scan', 'Data']) {
    await page.getByRole('tab', { name: view }).click();
    await scanMainView(page, `Map: ${view}`);
  }
});

test('navigation controls expose their selected state', async ({ page }) => {
  const modeGroup = page.getByRole('group', { name: 'Analysis Mode' });
  await expect(modeGroup.getByRole('button', { name: 'Single' })).toHaveAttribute('aria-pressed', 'true');

  const tabList = page.getByRole('tablist', { name: 'Analysis views' });
  await expect(tabList.getByRole('tab', { name: 'Fit Plot' })).toHaveAttribute('aria-selected', 'true');
  await tabList.getByRole('tab', { name: 'Data' }).click();
  await expect(tabList.getByRole('tab', { name: 'Data' })).toHaveAttribute('aria-selected', 'true');
  await scanMainView(page, 'Navigation after selecting Data');
});
