/**
 * The Tour box in a browser: journeys listed under who takes them, a stage
 * gone to taking the window there, and the box following a window chosen.
 *
 * The demo is drawn by the window's own API. What the harness answers is
 * stubbed at the route, so no stage here waits on a harness running.
 * `web/tests/pure/journeys.test.mjs` asserts the same over a model of the
 * page.
 */

import { expect, test, type Page } from '@playwright/test';

import { dismissOnboardingModal } from './helpers';

const SETTLED = 30_000;
const KEPT_KEY = 'cc:tour';

const envelope = (results: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ status: 200, message: 'Success', results }),
});

const DOWN = {
  unreachable: true, problem: 'nothing is answering at the harness', remedy: 'start it', where: 'http://harness.test',
};

/** Every read of the harness answers that nothing is there. */
async function harnessDown(page: Page): Promise<void> {
  await page.route('**/harness/**', (route) => route.fulfill(envelope(DOWN)));
}

async function open(page: Page): Promise<void> {
  await page.goto('/');
  await dismissOnboardingModal(page);
}

/** Whatever the page threw on the way: the box closed draws nothing, and throws nothing. */
let thrown: string[] = [];
test.beforeEach(({ page }) => {
  thrown = [];
  page.on('pageerror', (err) => thrown.push(err.message));
});
test.afterEach(() => {
  expect(thrown, 'errors the page threw').toEqual([]);
});

const box = (page: Page) => page.locator('.tour-box');
const tabsInFront = (page: Page) => page.locator('.lm_tab.lm_active').allTextContents();
const nodes = (page: Page) => page.locator('.graph-node');

test('Tour opens the box on the first stage, with every journey under who takes it', async ({ page }) => {
  await open(page);
  await expect(box(page)).toHaveCount(0);

  await page.locator('.gl-app-header__tour-btn').click();
  await expect(box(page)).toHaveAttribute('data-tour-place', 'code/open');
  await expect(box(page).locator('.tour-box__title')).toHaveText('Read a codebase · 1. Open');
  await expect(box(page).locator('optgroup')).toHaveCount(3);
  await expect(box(page).locator('optgroup[data-audience="operator"] option')).toHaveText(['Watch the harness', 'Compose a design']);
  await expect(box(page).locator('.tour-box__stage[aria-current="step"]')).toHaveText('1 Open');
  await expect(box(page).locator('.tour-box__back')).toBeDisabled();
  // The first stage draws nothing.
  await expect(nodes(page)).toHaveCount(0);
  await expect(box(page).locator('.tour-box__more')).toHaveCount(0);
});

test('going to a stage draws what it needs once and brings its windows forward', async ({ page }) => {
  let drawn = 0;
  await page.route('**/plotter/demo*', (route) => { drawn += 1; return route.continue(); });
  await open(page);
  await page.locator('.gl-app-header__tour-btn').click();

  await box(page).locator('.tour-box__next').click();
  await expect(box(page)).toHaveAttribute('data-tour-place', 'code/browse');
  await expect(nodes(page).first()).toBeVisible({ timeout: SETTLED });
  await expect(box(page).locator('.tour-box__did li')).toHaveText(['drew the demo']);
  expect(await tabsInFront(page)).toEqual(expect.arrayContaining([expect.stringContaining('Files'), expect.stringContaining('Graph')]));
  expect(drawn).toBe(1);

  // The next stage is staged on the same drawing: it is left as it is.
  await box(page).locator('.tour-box__next').click();
  await expect(box(page)).toHaveAttribute('data-tour-place', 'code/tune');
  await expect(page.locator('.lm_tab.lm_active', { hasText: 'Graph Settings' })).toHaveCount(1);
  await expect(box(page).locator('.tour-box__more')).toHaveCount(0);
  expect(drawn).toBe(1);
  // The rail follows the window the stage is about, as it follows a tab.
  await expect(page.locator('.gl-steps__step[aria-current="step"]')).toHaveAttribute('data-step', 'tune');
});

test('a drawing replaced since is drawn again', async ({ page }) => {
  let drawn = 0;
  await page.route('**/plotter/demo*', (route) => { drawn += 1; return route.continue(); });
  await harnessDown(page);
  await open(page);
  await page.locator('.gl-app-header__tour-btn').click();
  await box(page).locator('.tour-box__stage[data-stage="browse"]').click();
  await expect(box(page).locator('.tour-box__did li')).toHaveText(['drew the demo'], { timeout: SETTLED });

  // Another journey's stage asks for another drawing, which empties the canvas.
  await box(page).locator('.tour-box__journeys').selectOption('harness');
  await box(page).locator('.tour-box__stage[data-stage="calls"]').click();
  await expect(box(page).locator('.tour-box__needs')).toContainText('could not be drawn', { timeout: SETTLED });

  await box(page).locator('.tour-box__journeys').selectOption('code');
  await box(page).locator('.tour-box__stage[data-stage="browse"]').click();
  await expect(box(page).locator('.tour-box__did li')).toHaveText(['drew the demo'], { timeout: SETTLED });
  expect(drawn).toBe(2);
});

test('a journey chosen starts at its first stage, and a drawing the harness refuses is what the stage needs', async ({ page }) => {
  await harnessDown(page);
  await open(page);
  await page.locator('.gl-app-header__tour-btn').click();

  await box(page).locator('.tour-box__journeys').selectOption('harness');
  await expect(box(page)).toHaveAttribute('data-tour-place', 'harness/reading');
  await expect(page.locator('.gl-panel--harness')).toBeVisible({ timeout: SETTLED });

  await box(page).locator('.tour-box__stage[data-stage="calls"]').click();
  await expect(box(page).locator('.tour-box__needs')).toHaveText(
    'the harness\'s interactions could not be drawn: nothing is answering at the harness',
    { timeout: SETTLED },
  );
  await expect(box(page).locator('.tour-box__more')).toHaveAttribute('open', '');
  await expect(box(page).locator('.tour-box__more summary')).toHaveText('This stage needs something first');
  // The stage is entered all the same.
  await expect(page.locator('.gl-panel--interactions')).toBeVisible();
});

test('a window chosen that another stage owns moves the box there and draws nothing', async ({ page }) => {
  // Counted at the request: an empty canvas is also what a drawing on its way looks like.
  let drawn = 0;
  await page.route('**/plotter/demo*', (route) => { drawn += 1; return route.continue(); });
  await open(page);
  await page.locator('.gl-app-header__tour-btn').click();
  await expect(box(page)).toHaveAttribute('data-tour-place', 'code/open');

  await page.locator('.lm_tab', { hasText: 'Files' }).click();
  await expect(box(page)).toHaveAttribute('data-tour-place', 'code/browse');
  await expect(nodes(page)).toHaveCount(0);
  await expect(box(page).locator('.tour-box__more')).toHaveCount(0);

  // A window no stage of this journey owns leaves the box where it is.
  await page.locator('.lm_tab', { hasText: 'Graph' }).first().click();
  await expect(box(page)).toHaveAttribute('data-tour-place', 'code/browse');
  expect(drawn).toBe(0);
});

test('the box left open is open after a reload, on its stage, with nothing drawn', async ({ page }) => {
  await open(page);
  await page.locator('.gl-app-header__tour-btn').click();
  await box(page).locator('.tour-box__stage[data-stage="tune"]').click();
  await expect(nodes(page).first()).toBeVisible({ timeout: SETTLED });

  await page.reload();
  await expect(box(page)).toHaveAttribute('data-tour-place', 'code/tune');
  await expect(box(page).locator('.tour-box__needs')).toHaveText('the demo is not drawn: ↻ draws it');
  await expect(page.locator('.lm_tab.lm_active', { hasText: 'Graph Settings' })).toHaveCount(1);
  await expect(nodes(page)).toHaveCount(0);

  await box(page).locator('.tour-box__put').click();
  await expect(nodes(page).first()).toBeVisible({ timeout: SETTLED });
  await expect(box(page).locator('.tour-box__did li')).toHaveText(['drew the demo']);
});

test('closed, the box is gone and its journey is left; folded, it keeps its head alone', async ({ page }) => {
  await open(page);
  await page.locator('.gl-app-header__tour-btn').click();
  await box(page).locator('.tour-box__stage[data-stage="tune"]').click();
  await expect(page.locator('.lm_tab.lm_active', { hasText: 'Graph Settings' })).toHaveCount(1);

  await box(page).locator('.tour-box__head .tour-box__title').dblclick();
  await expect(box(page).locator('.tour-box__body')).toHaveCount(0);
  await expect(box(page).locator('.tour-box__title')).toHaveText('Read a codebase · 3. Tune');
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).folded, KEPT_KEY)).toBe(true);

  await box(page).locator('.tour-box__close').click();
  await expect(box(page)).toHaveCount(0);
  await expect(page.locator('.lm_tab.lm_active', { hasText: 'Graph Settings' })).toHaveCount(1);
  await expect(page.locator('.gl-app-header__tour-btn')).toHaveAttribute('aria-pressed', 'false');

  await page.reload();
  await expect(page.locator('.gl-shell')).toBeVisible();
  await expect(box(page)).toHaveCount(0);
});

test('in a narrow window the header has no Tour, and the walkthrough card opens the box', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await open(page);
  await expect(page.locator('.gl-app-header__tour-btn')).toBeHidden();

  await page.locator('.gl-app-header__help-btn').click();
  await page.locator('.cc-modal__tour-btn').click();
  await expect(page.locator('.cc-modal-backdrop')).toHaveCount(0);
  await expect(box(page)).toHaveAttribute('data-tour-place', 'code/open');
  // Whole inside the page, though it is narrower than the box's own place.
  const place = (await box(page).boundingBox())!;
  expect(place.x >= 0 && place.x + place.width <= 700).toBe(true);
});

test('the box takes no press meant for a window beside it', async ({ page }) => {
  await open(page);
  await page.locator('.gl-app-header__tour-btn').click();
  const place = await box(page).boundingBox();
  const header = await page.locator('.gl-app-header__panels-btn').boundingBox();
  expect(place && header && place.y > header.y + header.height).toBe(true);
  await page.locator('.gl-app-header__panels-btn').click();
  await expect(page.locator('.gl-app-header__panels-btn')).toHaveAttribute('aria-expanded', 'true');
});
