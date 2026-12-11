/**
 * The Voice panel, end to end.
 *
 * joe is a separate process this suite does not start. What the window's own
 * API answers for it is stubbed at `/estate/voice`, in the shape
 * `tests/test_speech.py` holds the real route to, and joe's page is stubbed at
 * the address that answer gives: a page of another origin, with a button that
 * counts its presses. The panel and the dock run as shipped.
 *
 * Each test names the mutation it was seen to fail under.
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { dismissOnboardingModal } from './helpers';

const SETTLED = 20_000;
const JOE = 'http://127.0.0.1:3998/joe/voice/';

const JOES_PAGE = `<!DOCTYPE html><title>Voice</title>
<body style="margin: 0; background: #08080c; color: #e6e6e6">
<button id="press" onclick="this.textContent = 'pressed ' + (++n)">not pressed</button>
<script>let n = 0;</script>`;

const DOWN = {
  unreachable: true,
  problem: 'nothing is answering at http://127.0.0.1:3998',
  remedy: 'start it with `uv run qm dashboard --start speech`',
  where: 'http://127.0.0.1:3998/api/health',
};

const envelope = (results: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ status: 200, message: 'Success', results }),
});

/** Stand in for the window's route and for joe's page; `loads` counts the page's. */
async function stand(page: Page, voice: () => unknown = () => ({ page: JOE })): Promise<{ loads: number; asked: number }> {
  const seen = { loads: 0, asked: 0 };
  await page.route(/\/estate\/voice$/, (route) => {
    seen.asked += 1;
    return route.fulfill(envelope(voice()));
  });
  await page.route(JOE, (route) => {
    seen.loads += 1;
    return route.fulfill({ status: 200, contentType: 'text/html', body: JOES_PAGE });
  });
  return seen;
}

async function open(page: Page, label: string): Promise<void> {
  await page.locator('.gl-app-header__add-btn').click();
  await page.locator('.gl-add-panel-menu__item', { hasText: new RegExp(`^${label}$`) }).click();
}

async function openVoice(page: Page): Promise<void> {
  await page.goto('/');
  await dismissOnboardingModal(page);
  await open(page, 'Voice');
  await page.locator('.gl-panel--voice').waitFor({ state: 'visible' });
}

const press = (page: Page) => page.frameLocator('.voice__frame').locator('#press');

test('joe\'s own window fills the panel, and a press in it is joe\'s', async ({ page }) => {
  // Mutations: give the frame no height -- it is the browser's 150px, not the
  // panel's; point it at joe's whole page -- the stub answers nothing there.
  await stand(page);
  await openVoice(page);

  await expect(press(page)).toHaveText('not pressed', { timeout: SETTLED });
  await press(page).click();
  await expect(press(page)).toHaveText('pressed 1');

  const panel = (await page.locator('.gl-panel--voice').boundingBox())!;
  const frame = (await page.locator('.voice__frame').boundingBox())!;
  expect(panel.height).toBeGreaterThan(200);
  expect(Math.abs(frame.width - panel.width)).toBeLessThan(2);
  expect(Math.abs(frame.height - panel.height)).toBeLessThan(2);
  await expect(page.locator('.voice__frame')).toHaveAttribute('title', /joe/);
});

test('with no joe the panel says so and what would change it, and tries again when asked', async ({ page }) => {
  // Mutations: draw the frame whatever came back -- it is empty; ask on an
  // interval -- it is asked more than once.
  let up = false;
  const seen = await stand(page, () => (up ? { page: JOE } : DOWN));
  await openVoice(page);

  const problem = page.locator('.voice__problem');
  await expect(problem).toContainText('nothing is answering', { timeout: SETTLED });
  await expect(problem).toContainText('--start speech');
  await expect(page.locator('.voice__frame')).toHaveCount(0);
  await page.waitForTimeout(6000);   // longer than any panel's interval
  expect(seen.asked).toBe(1);

  up = true;
  await page.locator('.voice__retry').click();
  await expect(press(page)).toBeVisible({ timeout: SETTLED });
  await expect(problem).toHaveCount(0);
  expect(seen.asked).toBe(2);
});

test('joe\'s window is loaded once, whatever is done in the others', async ({ page }) => {
  // Mutation: ask when the panel is drawn and not when it opens -- every
  // redraw asks again; key the frame by the time -- every redraw loads it
  // again, and what was being said in it is gone.
  const seen = await stand(page);
  await openVoice(page);
  await press(page).click();
  await expect(press(page)).toHaveText('pressed 1');

  await open(page, 'Harness');
  await page.locator('.gl-panel--harness').waitFor({ state: 'visible' });
  await page.waitForTimeout(6000);   // the Harness panel reads and redraws meanwhile
  await page.locator('.lm_tab', { hasText: /Voice/ }).click();
  await expect(press(page)).toHaveText('pressed 1');
  expect(seen).toEqual({ loads: 1, asked: 1 });
});

test('the Estate panel\'s speech row opens it', async ({ page }) => {
  // Mutation: register the panel under another id -- the button says no panel yet.
  await stand(page);
  await page.route(/\/estate\/seams$/, (route) => route.fulfill(envelope({
    seams: [{
      name: 'speech', role: 'talking with the harness aloud', ok: true, where: 'http://127.0.0.1:3998/api/health',
      schema: null, detail: 'allowed: microphone', problem: '', remedy: '', routes: ['/estate/voice'], panel: 'voice-panel',
    }],
    live: 1,
    caveat: 'every seam identified itself',
  })));
  await page.goto('/');
  await dismissOnboardingModal(page);
  await page.locator('.lm_tab', { hasText: /Estate/ }).click();
  await page.locator('.estate__row[data-seam="speech"] .estate__open').click({ timeout: SETTLED });
  await expect(press(page)).toBeVisible({ timeout: SETTLED });
});
