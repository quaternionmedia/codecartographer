/**
 * The harness's queue drawn from the Harness panel, end to end.
 *
 * The harness is a separate process this suite does not start, so what the
 * window's own API answers for it is stubbed at the route: `/harness/data`
 * with an empty reading, `/harness/queue` with counts and a mark, and
 * `/harness/queue/gjgf` with `fixtures/queue-graph.json` or
 * `fixtures/queue-graph-answered.json`, which are what the real route and
 * serializer return for three invented questions, waiting and then with one
 * answered. The panel, the state actions and the canvas all run as shipped.
 *
 * Each test names the mutation it was seen to fail under.
 */

import { readFileSync } from 'node:fs';

import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { dismissOnboardingModal } from './helpers';

const SETTLED = 20_000;
/** Read from `web/`, where the suite runs, as the other specs' fixtures are. */
const WAITING = 'tests/e2e/fixtures/queue-graph.json';
const ANSWERED = 'tests/e2e/fixtures/queue-graph-answered.json';

const markOf = (path: string): string =>
  (JSON.parse(readFileSync(path, 'utf-8')) as { results: { metadata: { mark: string } } }).results.metadata.mark;

const listing = () => ({
  rows: [], shown: 0, more: 0, more_is_floor: false, problem: '', remedy: '', where: 'http://harness',
});
const READING = { runs: listing(), queue: listing(), instructions: listing(), states: [], unplaced: [], caveat: '' };

const envelope = (results: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ status: 200, message: 'Success', results }),
});

const summary = (mark: string, waiting: number, answered: number) => ({
  where: 'http://harness/v1/human/requests?limit=500',
  counts: { questions: 3, waiting, answered, expired: 0, other: 0, projects: 2, unnamed: 0 },
  mark,
  may_hold_more: false,
});

const DOWN = {
  unreachable: true, problem: 'nothing is answering at http://127.0.0.1:3999',
  remedy: 'start it with `uv run qm dashboard --start harness`',
  where: 'http://127.0.0.1:3999/v1/human/requests?limit=500',
};

/** What the stubs answer with now, and how often each was asked. */
interface Harness {
  answered: boolean;
  down: boolean;
  counted: number;
  drawn: number;
}

async function stub(page: Page): Promise<Harness> {
  const harness: Harness = { answered: false, down: false, counted: 0, drawn: 0 };
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(READING)));
  await page.route(/\/harness\/queue(\?.*)?$/, (route) => {
    harness.counted += 1;
    return route.fulfill(envelope(harness.answered
      ? summary(markOf(ANSWERED), 2, 1)
      : summary(markOf(WAITING), 3, 0)));
  });
  await page.route(/\/harness\/queue\/gjgf/, (route) => {
    harness.drawn += 1;
    if (harness.down) return route.fulfill(envelope(DOWN));
    return route.fulfill({
      status: 200, contentType: 'application/json', path: harness.answered ? ANSWERED : WAITING,
    });
  });
  return harness;
}

async function openHarness(page: Page): Promise<void> {
  await page.goto('/');
  await dismissOnboardingModal(page);
  await page.locator('.gl-app-header__add-btn').click();
  await page.locator('.gl-add-panel-menu__item', { hasText: /^Harness$/ }).click();
  await page.locator('.gl-panel--harness').waitFor({ state: 'visible' });
}

const node = (page: Page, id: string) => page.locator(`g.graph-node[data-node-id="${id}"]`);
const edge = (page: Page, from: string, to: string) =>
  page.locator(`line.stream-edge[data-from="${from}"][data-to="${to}"]`);
const section = (page: Page) => page.locator('.gl-panel--harness [data-harness-list="queue-drawing"]');

/** Wait until the panel has counted the queue `more` times beyond `since`. */
async function counted(harness: Harness, since: number, more: number): Promise<void> {
  await expect.poll(() => harness.counted, { timeout: SETTLED }).toBeGreaterThanOrEqual(since + more);
}

test('a press draws the queue: a row for each question, from its project to what became of it', async ({ page }) => {
  // Mutations: leave `queueSection()` out of the panel's view -- there is no
  // button; draw nothing in `drawQueue` -- no node arrives; give the
  // provenance strip another kind -- the caveat is absent.
  const harness = await stub(page);
  await openHarness(page);

  await expect(section(page).locator('.harness__queue-counts'))
    .toHaveText('3 questions under 2 projects: 3 waiting on a person', { timeout: SETTLED });
  await expect(page.locator('g.graph-node')).toHaveCount(0);

  await section(page).locator('.harness__queue-draw').click();
  await expect(page.locator('g.graph-node')).toHaveCount(6, { timeout: SETTLED });
  for (const id of ['project:alpha', 'project:beta', 'question:a-1', 'question:a-2', 'question:b-1', 'outcome:waiting']) {
    await expect(node(page, id)).toHaveCount(1);
  }
  await expect(edge(page, 'project:alpha', 'question:a-1')).toHaveCount(1);
  await expect(edge(page, 'question:a-1', 'outcome:waiting')).toHaveCount(1);
  expect(harness.drawn).toBe(1);

  // The panel comes back to say what the drawing is of.
  await page.locator('.lm_tab', { hasText: 'Harness' }).click();
  await expect(section(page).locator('.queue-graph__caveat')).toContainText('what became of it');
  await expect(section(page).locator('.queue-graph__provenance')).toContainText('http://harness');
});

test('a list that has changed draws the queue again with no press, and one that has not does not', async ({ page }) => {
  // Mutations: drop `readQueue()` from the panel's `ask` -- the answer never
  // reaches the canvas; return true from `queueFollowDue` whatever the marks
  // -- the graph is asked for again while the list has not changed.
  const harness = await stub(page);
  await openHarness(page);
  await section(page).locator('.harness__queue-draw').click();
  await expect(edge(page, 'question:a-1', 'outcome:waiting')).toHaveCount(1, { timeout: SETTLED });

  // Two more readings of a list that has not changed: nothing is drawn again.
  await counted(harness, harness.counted, 2);
  expect(harness.drawn).toBe(1);
  await expect(page.locator('.harness__queue-followed')).toHaveCount(0);

  // Somebody answers at another surface. No control here is pressed.
  harness.answered = true;
  await expect(edge(page, 'question:a-1', 'outcome:answer:accept')).toHaveCount(1, { timeout: SETTLED });
  await expect(edge(page, 'question:a-1', 'outcome:waiting')).toHaveCount(0);
  await expect(edge(page, 'question:a-2', 'outcome:waiting')).toHaveCount(1);
  expect(harness.drawn).toBe(2);

  await page.locator('.lm_tab', { hasText: 'Harness' }).click();
  await expect(section(page).locator('.harness__queue-counts'))
    .toHaveText('3 questions under 2 projects: 2 waiting on a person, 1 answered');
  await expect(section(page).locator('.harness__queue-followed')).toContainText('for a list that had changed');

  // And then it is still again.
  await counted(harness, harness.counted, 2);
  expect(harness.drawn).toBe(2);
});

test('unfollowed, the drawing stays as drawn while the list moves on', async ({ page }) => {
  // Mutation: ignore the checkbox in `readQueue` -- the answer is drawn.
  const harness = await stub(page);
  await openHarness(page);
  await section(page).locator('.harness__queue-draw').click();
  await expect(edge(page, 'question:a-1', 'outcome:waiting')).toHaveCount(1, { timeout: SETTLED });

  await page.locator('.lm_tab', { hasText: 'Harness' }).click();
  await section(page).locator('.harness__queue-follow').uncheck();
  await expect(section(page).locator('.harness__queue-hint')).toContainText('stays as drawn until it is drawn again');

  harness.answered = true;
  await counted(harness, harness.counted, 2);
  await expect(section(page).locator('.harness__queue-counts')).toContainText('1 answered');
  expect(harness.drawn).toBe(1);
  await expect(edge(page, 'question:a-1', 'outcome:waiting')).toHaveCount(1);
  await expect(node(page, 'outcome:answer:accept')).toHaveCount(0);
});

test('a queue that cannot be drawn is its sentence with a way back, and not an empty canvas called a queue', async ({ page }) => {
  // Mutation: hold the problem under another field -- the sentence is absent.
  const harness = await stub(page);
  harness.down = true;
  await openHarness(page);
  await section(page).locator('.harness__queue-draw').click();

  const problem = section(page).locator('.harness-queue__problem');
  await expect(problem).toBeVisible({ timeout: SETTLED });
  await expect(problem).toHaveAttribute('data-kind', 'unreachable');
  await expect(problem.locator('.harness-queue__problem-what')).toHaveText('nothing is answering at http://127.0.0.1:3999');
  await expect(page.locator('g.graph-node')).toHaveCount(0);
  await expect(section(page).locator('.queue-graph__caveat')).toHaveCount(0);

  harness.down = false;
  await problem.locator('.harness-queue__retry').click();
  await expect(node(page, 'outcome:waiting')).toHaveCount(1, { timeout: SETTLED });
  await page.locator('.lm_tab', { hasText: 'Harness' }).click();
  await expect(section(page).locator('.harness-queue__problem')).toHaveCount(0);
});

test('followed, a queue the harness does not answer for again stays on the canvas, with the problem in the panel', async ({ page }) => {
  // Mutation: clear the canvas before following -- a harness that stops
  // answering empties a drawing nobody asked to lose.
  const harness = await stub(page);
  await openHarness(page);
  await section(page).locator('.harness__queue-draw').click();
  await expect(edge(page, 'question:a-1', 'outcome:waiting')).toHaveCount(1, { timeout: SETTLED });

  harness.down = true;
  harness.answered = true;
  await page.locator('.lm_tab', { hasText: 'Harness' }).click();
  await expect(section(page).locator('.harness-queue__problem')).toBeVisible({ timeout: SETTLED });
  await expect(page.locator('g.graph-node')).toHaveCount(6);
  await expect(edge(page, 'question:a-1', 'outcome:waiting')).toHaveCount(1);
  await expect(section(page).locator('.harness__queue-followed')).toHaveCount(0);
});
