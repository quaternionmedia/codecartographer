/**
 * The Coverage panel, end to end.
 *
 * The harness is a separate process this suite does not start, so what the
 * window's own API answers for it is stubbed at the route: `/harness/coverage`
 * with `fixtures/coverage.json` and `/harness/coverage/gjgf` with
 * `fixtures/coverage-graph.json`, which are what the real routes, serializer
 * and layout return for the invented harness `tests/test_coverage.py` stands
 * in. That harness lists eight routes; this window uses five of them and
 * uses others it does not list. `/harness/surfaces` and its graph are
 * stubbed the same way with `fixtures/surfaces.json` and
 * `fixtures/surfaces-graph.json`, what the real routes return for the three
 * surfaces `tests/test_surfaces.py` invents. The panel, the state actions,
 * the wording functions and the canvas all run as shipped.
 *
 * Each test names the mutation it was seen to fail under.
 */

import { readFileSync } from 'node:fs';

import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { dismissOnboardingModal } from './helpers';

const SETTLED = 20_000;
/** Read from `web/`, where the suite runs, as the other specs' fixtures are. */
const LIST = 'tests/e2e/fixtures/coverage.json';
const GRAPH = 'tests/e2e/fixtures/coverage-graph.json';

const envelope = (results: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ status: 200, message: 'Success', results }),
});

const SURFACES = 'tests/e2e/fixtures/surfaces.json';
const SURFACES_GRAPH = 'tests/e2e/fixtures/surfaces-graph.json';

const listAnswer = { status: 200, contentType: 'application/json', path: LIST };
const graphAnswer = { status: 200, contentType: 'application/json', path: GRAPH };
const surfacesAnswer = { status: 200, contentType: 'application/json', path: SURFACES };
const surfacesGraphAnswer = { status: 200, contentType: 'application/json', path: SURFACES_GRAPH };
const DOWN = {
  unreachable: true, problem: 'nothing is answering at http://127.0.0.1:3999',
  remedy: 'start it with `uv run qm dashboard --start harness`', where: 'http://127.0.0.1:3999/openapi.json',
};

const node = (page: Page, id: string) => page.locator(`g.graph-node[data-node-id="${id}"]`);
const edge = (page: Page, from: string, to: string) =>
  page.locator(`line.stream-edge[data-from="${from}"][data-to="${to}"]`);
const leaving = (page: Page, from: string) => page.locator(`line.stream-edge[data-from="${from}"]`);
const rows = (page: Page, section: string) =>
  page.locator(`.gl-panel--coverage [data-coverage="${section}"] .coverage__route`);

async function openCoverage(page: Page): Promise<void> {
  await page.goto('/');
  await dismissOnboardingModal(page);
  await page.locator('.gl-app-header__add-btn').click();
  await page.locator('.gl-add-panel-menu__item', { hasText: /^Coverage$/ }).click();
  await page.locator('.gl-panel--coverage').waitFor({ state: 'visible' });
}

/** Stand in for the four routes, each matched by its own path. */
async function stand(page: Page, how: {
  list?: () => Record<string, unknown>; graph?: () => Record<string, unknown>;
  surfaces?: () => Record<string, unknown>; surfacesGraph?: () => Record<string, unknown>;
} = {}): Promise<void> {
  await page.route(/\/harness\/coverage(\?|$)/, (route) => route.fulfill(how.list ? how.list() : listAnswer));
  await page.route(/\/harness\/coverage\/gjgf/, (route) => route.fulfill(how.graph ? how.graph() : graphAnswer));
  await page.route(/\/harness\/surfaces(\?|$)/,
    (route) => route.fulfill(how.surfaces ? how.surfaces() : surfacesAnswer));
  await page.route(/\/harness\/surfaces\/gjgf/,
    (route) => route.fulfill(how.surfacesGraph ? how.surfacesGraph() : surfacesGraphAnswer));
}

const surface = (page: Page, name: string) =>
  page.locator(`.gl-panel--coverage [data-coverage="surfaces"] [data-surface="${name}"]`);

test('the routes are counted and listed by whether this window uses them', async ({ page }) => {
  // Mutations: list every route under the reads not made -- a route in use
  // is among them; leave the sentence that counts the routes not used out;
  // show a route's uses by the panel's id.
  await stand(page);
  await openCoverage(page);
  const panel = page.locator('.gl-panel--coverage');
  await expect(panel.locator('.coverage__server')).toHaveText('A Harness 9');
  await expect(panel.locator('.coverage__used')).toHaveText(
    'the harness lists 8 routes; this window reads 4 and writes 1 of them, 5 in all');
  await expect(panel.locator('.coverage__holes')).toHaveText('not used by this window: 1 it could read and 2 it could write');
  await expect(rows(page, 'unread')).toHaveCount(1);
  await expect(rows(page, 'unread')).toHaveAttribute('data-route', 'GET /v1/tongs');
  await expect(rows(page, 'unwritten')).toHaveCount(2);
  await expect(rows(page, 'unwritten').first()).toHaveAttribute('data-route', 'POST /v1/human/requests');
  await expect(rows(page, 'used')).toHaveCount(5);
  const read = page.locator('[data-coverage="used"] [data-route="GET /v1/human/requests"]');
  await expect(read.locator('.coverage__uses')).toHaveText('GET /harness/data · Harness; GET /harness/interactions · Interactions');
  await expect(rows(page, 'unread').locator('.coverage__uses')).toHaveCount(0);
});

test('a route this window uses and the harness does not list is listed apart', async ({ page }) => {
  // Mutation: leave the section out -- a window ahead of its harness reads as whole.
  await stand(page);
  await openCoverage(page);
  const apart = page.locator('[data-coverage="unserved"] [data-route="GET /v1/topology/encoding"]');
  await expect(apart).toHaveAttribute('data-kind', 'unserved');
  await expect(apart.locator('.coverage__uses')).toHaveText('GET /estate/seams · Estate');
  await expect(page.locator('[data-coverage="unread"] [data-route="GET /v1/topology/encoding"]')).toHaveCount(0);
});

test('the routes are drawn, and a route this window does not use is a row that stops', async ({ page }) => {
  // Mutations: ask for the interactions graph -- the canvas holds no route;
  // ask without the reading order -- the first drawing is by Graph
  // Settings' algorithm.
  await stand(page);
  await openCoverage(page);
  const asked = page.waitForRequest(/\/harness\/coverage\/gjgf/);
  await page.locator('.coverage__draw').click();
  expect(new URL((await asked).url()).searchParams.get('layout')).toBe('Reading_Order');
  await expect(node(page, 'route:GET /v1/tongs')).toBeVisible({ timeout: SETTLED });
  await expect(edge(page, 'group:tongs', 'route:GET /v1/tongs')).toHaveCount(1);
  await expect(leaving(page, 'route:GET /v1/tongs')).toHaveCount(0);
  await expect(leaving(page, 'route:POST /v1/threads/import')).toHaveCount(0);
  await expect(edge(page, 'route:GET /v1/threads', 'window:GET /harness/threads')).toHaveCount(1);
  await expect(edge(page, 'window:GET /harness/threads', 'panel:threads-panel')).toHaveCount(1);
  await expect(node(page, 'route:GET /v1/tongs')).toContainText('this window does not read it');
});

test('the graph on the canvas says what cannot be read from it', async ({ page }) => {
  // Mutation: give the provenance another kind -- the caveat is not shown under the panel.
  await stand(page);
  await openCoverage(page);
  await page.locator('.coverage__draw').click();
  await expect(node(page, 'route:GET /v1/tongs')).toBeVisible({ timeout: SETTLED });
  await page.locator('.lm_tab', { hasText: 'Coverage' }).click();
  await expect(page.locator('.gl-panel--coverage')).toContainText('not how much of its answer a panel shows');
});

test('a harness that is not answering is its sentence, and reading again lists the routes', async ({ page }) => {
  // Mutations: list no route and say nothing -- it reads as a harness that
  // serves nothing; make *try again* do nothing.
  let down = true;
  await stand(page, {
    list: () => (down ? envelope(DOWN) : listAnswer),
    surfaces: () => (down ? envelope(DOWN) : surfacesAnswer),
  });
  await openCoverage(page);
  const panel = page.locator('.gl-panel--coverage');
  await expect(panel).toContainText('nothing is answering at http://127.0.0.1:3999');
  await expect(panel).toContainText('uv run qm dashboard --start harness');
  await expect(panel.locator('.coverage__route')).toHaveCount(0);
  await expect(panel.locator('.coverage__draw')).toHaveCount(0);
  down = false;
  await panel.locator('[data-coverage="summary"]').getByRole('button', { name: /again/i }).click();
  await expect(rows(page, 'unread')).toHaveCount(1);
  await expect(panel.locator('.coverage__surface')).toHaveCount(3);
  await expect(panel).not.toContainText('nothing is answering');
});

test('a drawing that failed is its sentence in the panel, and the list stays', async ({ page }) => {
  // Mutation: leave the drawing's problem out of the panel -- the control does nothing a reader can see.
  await stand(page, { graph: () => envelope(DOWN) });
  await openCoverage(page);
  await expect(rows(page, 'used')).toHaveCount(5);
  await page.locator('.coverage__draw').click();
  const panel = page.locator('.gl-panel--coverage');
  await expect(panel).toContainText('nothing is answering at http://127.0.0.1:3999');
  await expect(rows(page, 'used')).toHaveCount(5);
  await expect(node(page, 'route:GET /v1/tongs')).toHaveCount(0);
});

test('read again asks the harness again and shows what it now lists', async ({ page }) => {
  // Mutation: make *read again* redraw without asking -- the route that is now used stays listed as not.
  let later = false;
  const now = () => {
    const answer = JSON.parse(readFileSync(LIST, 'utf8'));
    const tools = answer.results.routes.find((found: { path: string }) => found.path === '/v1/tongs');
    tools.kind = 'read';
    tools.uses = [{ method: 'GET', route: '/harness/tools', panel: 'harness-panel', label: 'Harness' }];
    answer.results.counts.unread = 0;
    answer.results.counts.read = 5;
    return { status: 200, contentType: 'application/json', body: JSON.stringify(answer) };
  };
  await stand(page, { list: () => (later ? now() : listAnswer) });
  await openCoverage(page);
  await expect(rows(page, 'unread')).toHaveCount(1);
  later = true;
  await page.locator('.coverage__again').click();
  await expect(rows(page, 'unread')).toHaveCount(0);
  await expect(rows(page, 'used')).toHaveCount(6);
  await expect(page.locator('.coverage__holes')).toHaveText('not used by this window: 0 it could read and 2 it could write');
});

test('each other surface says what it calls of the harness and what this window does not use', async ({ page }) => {
  // Mutations: leave a surface that calls nothing out of the list; show
  // every route a surface calls as not used; leave the list of routes left
  // out of the panel.
  await stand(page);
  await openCoverage(page);
  const panel = page.locator('.gl-panel--coverage');
  await expect(panel.locator('.coverage__calling')).toHaveText(
    '2 of 3 other surfaces call the harness; 2 of the routes they call are not used by this window');
  await expect(panel.locator('.coverage__surface')).toHaveCount(3);
  await expect(surface(page, 'terminal').locator('.estate__name')).toHaveText('terminal · dossier');
  await expect(surface(page, 'terminal').locator('.coverage__calls')).toHaveText(
    'calls 5 of the harness\'s routes; this window uses 2 of them; 2 it does not; 1 this harness does not list');
  await expect(surface(page, 'terminal').locator('.coverage__left')).toHaveText('POST /v1/threads/import; GET /v1/tongs');
  await expect(surface(page, 'editor').locator('.coverage__calls')).toHaveText('calls none of the harness\'s routes');
  await expect(surface(page, 'editor').locator('.coverage__left')).toHaveCount(0);
  await expect(rows(page, 'left')).toHaveCount(2);
  const tools = page.locator('[data-coverage="left"] [data-route="GET /v1/tongs"]');
  await expect(tools.locator('.coverage__called')).toHaveText('called by terminal, prose');
});

test('the surfaces are drawn, and a route this window does not use is a row that stops', async ({ page }) => {
  // Mutations: ask for the coverage graph -- the canvas holds no surface;
  // ask without the reading order -- the first drawing is by Graph
  // Settings' algorithm.
  await stand(page);
  await openCoverage(page);
  const asked = page.waitForRequest(/\/harness\/surfaces\/gjgf/);
  await page.locator('.coverage__draw-surfaces').click();
  expect(new URL((await asked).url()).searchParams.get('layout')).toBe('Reading_Order');
  await expect(node(page, 'surface:terminal')).toBeVisible({ timeout: SETTLED });
  await expect(edge(page, 'surface:terminal', 'route:terminal:GET /v1/tongs')).toHaveCount(1);
  await expect(leaving(page, 'route:terminal:GET /v1/tongs')).toHaveCount(0);
  await expect(edge(page, 'route:prose:GET /v1/threads', 'window:GET /harness/threads')).toHaveCount(1);
  await expect(edge(page, 'window:GET /harness/threads', 'panel:threads-panel')).toHaveCount(1);
  await expect(node(page, 'surface:editor')).toContainText('calls none of the harness');
  await expect(leaving(page, 'surface:editor')).toHaveCount(0);
});

test('the surfaces graph on the canvas says what cannot be read from it', async ({ page }) => {
  // Mutation: give the provenance another kind -- the caveat is not shown under the panel.
  await stand(page);
  await openCoverage(page);
  await page.locator('.coverage__draw-surfaces').click();
  await expect(node(page, 'surface:terminal')).toBeVisible({ timeout: SETTLED });
  await page.locator('.lm_tab', { hasText: 'Coverage' }).click();
  await expect(page.locator('.gl-panel--coverage')).toContainText('not held against them');
});

test('the surfaces of a harness that is not answering are its sentence, and the routes stay listed', async ({ page }) => {
  // Mutation: list no surface and say nothing -- it reads as an estate where nothing else calls the harness.
  await stand(page, { surfaces: () => envelope(DOWN) });
  await openCoverage(page);
  const section = page.locator('.gl-panel--coverage [data-coverage="surfaces"]');
  await expect(section).toContainText('nothing is answering at http://127.0.0.1:3999');
  await expect(section).toContainText('No surface is listed');
  await expect(section.locator('.coverage__surface')).toHaveCount(0);
  await expect(section.locator('.coverage__draw-surfaces')).toHaveCount(0);
  await expect(rows(page, 'used')).toHaveCount(5);
});
