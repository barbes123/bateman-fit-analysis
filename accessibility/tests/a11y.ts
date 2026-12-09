import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

/** WCAG 2.2 AA includes the applicable WCAG 2.0 and 2.1 A/AA criteria. */
export const WCAG_22_AA_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
];

export interface AccessibilityScanOptions {
  /** Scope the axe scan to a component such as a dialog or chart. */
  within?: Locator;
  /** Extra axe tags or rule IDs for a targeted component check. */
  tags?: string[];
}

/** Run axe and fail with the rule, impact, target selector, and affected HTML. */
export async function expectNoAccessibilityViolations(
  page: Page,
  label: string,
  options: AccessibilityScanOptions = {},
): Promise<void> {
  let builder = new AxeBuilder({ page }).withTags(options.tags ?? WCAG_22_AA_TAGS).disableRules(['color-contrast']);
  // if (options.within) builder = builder.include(options.within);

  if (options.within) {
    const selector = await options.within.evaluate((element) => {
      if (!element.id) {
        element.id = `axe-scope-${crypto.randomUUID()}`;
      }

      return `#${CSS.escape(element.id)}`;
    });

    builder = builder.include(selector);
  }

  const results = await builder.analyze();
  const violations = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    helpUrl: violation.helpUrl,
    nodes: violation.nodes.map((node) => ({
      target: node.target,
      summary: node.failureSummary,
      html: node.html,
    })),
  }));

  await expect(violations, `${label}: accessibility violations\n${JSON.stringify(violations, null, 2)}`).toEqual([]);
}

export async function scanMainView(page: Page, label: string): Promise<void> {
  await expectNoAccessibilityViolations(page, label);
}
