# Accessibility tests

This directory contains end-to-end accessibility checks for the React/Vite application. The suite uses Playwright with `@axe-core/playwright` and evaluates applicable WCAG 2.0 A/AA, WCAG 2.1 A/AA, and WCAG 2.2 AA axe rules. It audits the main analysis views, controls, navigation, dialogs, Plotly output, and validation/status feedback.

## Proposed dependencies and package script

No dependencies have been installed and `package.json` has not been changed. After approval, add these development dependencies:

```sh
npm install --save-dev @playwright/test @axe-core/playwright
npx playwright install chromium
```

Add this script under `scripts` in `package.json`:

```json
"test:a11y": "playwright test --config=accessibility/playwright.config.ts"
```

This proposal is also saved in [`package-json-proposal.json`](./package-json-proposal.json).

## Run

Start the application in one terminal:

```sh
npm run dev
```

Then run the accessibility suite from the project root in another terminal:

```sh
npm run test:a11y
```

The Playwright configuration targets `http://127.0.0.1:3000` and deliberately does not launch a server. To use a different local port, change `baseURL` in `accessibility/playwright.config.ts`.

The standard Playwright output identifies failing tests. Each axe failure includes the rule ID, impact, help link, CSS target(s), failure summary, and affected HTML. Playwright traces are retained on failure, and the HTML report is written under `playwright-report/accessibility`.

## Extending coverage

Add scenarios under `accessibility/tests/` and use `expectNoAccessibilityViolations(page, label, { within })` from `tests/a11y.ts`. Omit `within` for a full-page scan; pass a Playwright locator to focus on a component such as a dialog or chart. The helper applies the shared WCAG 2.2 AA tags and prints affected elements when a violation is found.
