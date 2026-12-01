/**
 * A question about a pull request, opened as what it changes on the canvas.
 *
 * The harness, GitHub and the repository are each a process or a host this
 * suite does not reach, so what the window's own API answers for them is
 * stubbed at the route: `/harness/data` with one question that names a pull
 * request and one that names nothing, `/harness/change` with what that pull
 * request changes, and `/parse/stream-url` with a small repository as the
 * parser streams one. The panel, the join and the canvas extension all run as
 * shipped.
 *
 * Each test names the mutation it was seen to fail under.
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { dismissOnboardingModal } from './helpers';

const SETTLED = 20_000;
const ADDRESS = 'https://github.com/org/alpha/pull/7';

const listing = (rows: unknown[]) => ({
  rows, shown: rows.length, more: 0, more_is_floor: false, problem: '', remedy: '', where: 'http://harness',
});

const ask = (id: string, more: Record<string, unknown>) => ({
  id, prompt: `Is ${id} yours?`, status: 'pending', request_type: 'approval',
  options: ['accept', 'reject', 'later'], created_at: '2026-01-01T00:00:00', expires_at: '2026-01-02T00:00:00',
  project: null, instruction_id: null, spend: null,
  address: null, summary: null, changes: null, standing: null, last: null, options_mean: null,
  starts: [], ...more,
});

const READING = {
  runs: listing([]),
  queue: listing([
    ask('q-pull', { address: ADDRESS, options_mean: 'accept: it is yours to act on. reject: it is not.' }),
    ask('q-said', { summary: 'What the question is about, in its own words.', changes: '+4 −1 in 2 files',
      standing: 'ready, with its checks passed' }),
    ask('q-work', { options: ['merge', 'review', 'later'],
      last: 'After review, which ended done: nothing stands in the way.',
      starts: [{ option: 'merge', text: 'Merge it where the rules allow.' },
        { option: 'review', text: 'Review it and say what stands in the way.' }, 'not a start', { option: 7 }] }),
    ask('q-bare', {}),
  ]),
  instructions: listing([]), states: [], unplaced: [], caveat: '',
};

const CHANGE = {
  address: ADDRESS, repository: 'org/alpha', url: 'https://github.com/org/alpha', number: 7,
  title: 'The reader asks for the oldest', summary: 'The reader took the newest row for the first.',
  author: 'pat', base: 'main', head: 'fix/oldest', default_branch: 'main', against_default: true,
  state: { open: true, draft: false, merged: false, mergeable: 'clean' },
  opened: '2026-01-01T00:00:00Z', updated: '2026-01-02T00:00:00Z', commits: 2,
  additions: 12, deletions: 3, changed: 3,
  files: [
    { path: 'src/gate.py', status: 'modified', additions: 9, deletions: 1, previous: '', symbols: ['request_for'] },
    { path: '.github/workflows/check.yml', status: 'added', additions: 3, deletions: 0, previous: '', symbols: [] },
    { path: 'old.db', status: 'removed', additions: 0, deletions: 2, previous: '', symbols: [] },
  ],
  files_more: 0, caveat: 'Read from GitHub for this press and not kept.',
  where: 'https://api.github.com/repos/org/alpha/pulls/7',
};

const DOWN = {
  unreadable: true, problem: 'GitHub answered 404', remedy: 'there is no such pull request',
  where: 'https://api.github.com/repos/org/alpha/pulls/7',
};

const envelope = (results: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ status: 200, message: 'Success', results }),
});

/** A small repository as the parser streams one: two folders, two files, three symbols. */
function stream(): string {
  const lines: string[] = [];
  const event = (name: string, data: unknown) => lines.push(`event: ${name}\ndata: ${JSON.stringify(data)}\n`);
  const node = (id: string, label: string, depth: number, kind: string, x: number, y: number) =>
    ({ id, label, depth, kind, language: 'python', file: '', line: 0, meta: {}, x, y, size: 30 });
  const nodes = [
    node('dir::org/alpha', 'org/alpha', 0, 'directory', 0, 0),
    node('dir::org/alpha/src', 'src', 0, 'directory', -40, 0),
    node('dir::org/alpha/.github/workflows', 'workflows', 0, 'directory', 40, 0),
    node('file::org/alpha/src/gate.py', 'gate.py', 1, 'file', -60, 20),
    node('file::org/alpha/src/other.py', 'other.py', 1, 'file', -60, -20),
    node('gate.request_for', 'request_for', 2, 'function', -80, 30),
    node('gate.untouched', 'untouched', 2, 'function', -80, 10),
    node('other.request_for', 'request_for', 2, 'function', -80, -30),
  ];
  const edges = [
    ['dir::org/alpha', 'dir::org/alpha/src'], ['dir::org/alpha', 'dir::org/alpha/.github/workflows'],
    ['dir::org/alpha/src', 'file::org/alpha/src/gate.py'], ['dir::org/alpha/src', 'file::org/alpha/src/other.py'],
    ['file::org/alpha/src/gate.py', 'gate.request_for'], ['file::org/alpha/src/gate.py', 'gate.untouched'],
    ['file::org/alpha/src/other.py', 'other.request_for'],
  ];
  event('meta', { nodeCount: nodes.length, edgeCount: edges.length, layout: 'Spring', phase: 'structure' });
  for (const found of nodes) event('node', found);
  for (const [source, target] of edges) event('edge', { source, target, kind: 'contains' });
  event('done', { elapsed_ms: 1 });
  // Each event ends at a blank line, the last one too.
  return `${lines.join('\n')}\n`;
}

interface Stubs {
  /** What `/harness/change` answers with now, and each address it was asked for. */
  down: boolean;
  asked: string[];
  streamed: string[];
}

async function stub(page: Page): Promise<Stubs> {
  const stubs: Stubs = { down: false, asked: [], streamed: [] };
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(READING)));
  await page.route(/\/harness\/queue(\?.*)?$/, (route) => route.fulfill(envelope({
    where: 'http://harness', counts: { questions: 3, waiting: 3, answered: 0, expired: 0, other: 0, projects: 1, unnamed: 2 },
    mark: 'aaaa', may_hold_more: false,
  })));
  await page.route(/\/harness\/change\?/, (route) => {
    stubs.asked.push(new URL(route.request().url()).searchParams.get('address') ?? '');
    return route.fulfill(envelope(stubs.down ? DOWN : CHANGE));
  });
  await page.route('**/parse/stream-url', (route) => {
    stubs.streamed.push(String((route.request().postDataJSON() as { url?: unknown }).url));
    return route.fulfill({ status: 200, contentType: 'text/event-stream', body: stream() });
  });
  await page.route('**/repo/tree?**', (route) => route.fulfill({ json: { status: 200, message: 'stubbed', results: {
    info: { owner: 'org', name: 'alpha', url: 'https://github.com/org/alpha' }, size: 0,
    root: { name: '', size: 0, folders: [], files: [] }, is_partial: false,
  } } }));
  return stubs;
}

async function openHarness(page: Page): Promise<void> {
  await page.goto('/');
  await dismissOnboardingModal(page);
  await page.locator('.gl-app-header__add-btn').click();
  await page.locator('.gl-add-panel-menu__item', { hasText: /^Harness$/ }).click();
  await page.locator('.gl-panel--harness').waitFor({ state: 'visible' });
}

const row = (page: Page, id: string) => page.locator(`.gl-panel--harness [data-ask="${id}"]`);
const node = (page: Page, id: string) => page.locator(`g.graph-node[data-node-id="${id}"]`);

test('a question says what its context says of itself, and only one about a pull request offers its change', async ({ page }) => {
  // Mutations: offer the control on every row -- the bare question has one;
  // leave what the context says off the row -- the summary is absent; leave
  // what each answer does unsaid.
  await stub(page);
  await openHarness(page);

  const said = row(page, 'q-said');
  await expect(said.locator('.harness__ask-summary')).toHaveText('What the question is about, in its own words.', { timeout: SETTLED });
  await expect(said.locator('.harness__ask-changes')).toHaveText('+4 −1 in 2 files');
  await expect(said.locator('.harness__ask-standing')).toHaveText('ready, with its checks passed');
  await expect(said.locator('.harness__open-change')).toHaveCount(0);

  const pull = row(page, 'q-pull');
  await expect(pull.locator('.harness__open-change')).toHaveText('open what it changes');
  await expect(pull.locator('.harness__ask-address')).toHaveAttribute('href', ADDRESS);
  await expect(pull.locator('.harness__ask-means')).toHaveText('accept: it is yours to act on. reject: it is not.');

  const bare = row(page, 'q-bare');
  await expect(bare.locator('.harness__open-change, .harness__ask-address, .harness__ask-summary, .harness__ask-means')).toHaveCount(0);
  await expect(page.locator('g.graph-node')).toHaveCount(0);
});

test('a question says what each of its options starts, and what the work last started on it came to', async ({ page }) => {
  // Mutations: leave what an option starts off the row -- the person consents
  // to words they are not shown; show a start that is not an option with
  // words; leave what the last work came to unsaid; show starts on a question
  // that names none.
  await stub(page);
  await openHarness(page);

  const work = row(page, 'q-work');
  await expect(work.locator('.harness__ask-last')).toHaveText('After review, which ended done: nothing stands in the way.', { timeout: SETTLED });
  const starts = work.locator('.harness__ask-start');
  await expect(starts).toHaveCount(2);
  await expect(starts.nth(0)).toHaveAttribute('data-option', 'merge');
  await expect(starts.nth(0)).toHaveText('merge starts: Merge it where the rules allow.');
  await expect(starts.nth(1)).toHaveText('review starts: Review it and say what stands in the way.');
  // The list runs the width the row's own words run, and sits above the controls that answer.
  const list = await work.locator('.harness__ask-starts').boundingBox();
  const means = await row(page, 'q-pull').locator('.harness__ask-means').boundingBox();
  const answers = await work.locator('.harness__answers').boundingBox();
  expect(list && means && answers).toBeTruthy();
  expect(Math.abs(list!.width - means!.width)).toBeLessThan(2);
  expect(list!.y + list!.height).toBeLessThanOrEqual(answers!.y + 1);

  for (const id of ['q-said', 'q-pull', 'q-bare']) {
    await expect(row(page, id).locator('.harness__ask-starts, .harness__ask-last')).toHaveCount(0);
  }
});

test('a press reads the pull request, draws its repository and marks what it changes', async ({ page }) => {
  // Mutations: draw the repository and mark nothing; mark the file and not
  // the symbol its patch names; mark every node of that name; leave a file
  // the drawing has no node for on its folder; leave what is not marked as
  // bright as what is.
  const stubs = await stub(page);
  await openHarness(page);
  await row(page, 'q-pull').locator('.harness__open-change').click();

  await expect(node(page, 'file::org/alpha/src/gate.py')).toHaveAttribute('data-change', 'file', { timeout: SETTLED });
  await expect(node(page, 'file::org/alpha/src/gate.py')).toHaveAttribute('data-change-status', 'modified');
  await expect(node(page, 'file::org/alpha/src/gate.py').locator('.change-ring')).toHaveCount(1);
  await expect(node(page, 'gate.request_for')).toHaveAttribute('data-change', 'symbol');
  await expect(node(page, 'gate.untouched')).not.toHaveAttribute('data-change', /.*/);
  await expect(node(page, 'other.request_for')).not.toHaveAttribute('data-change', /.*/);
  await expect(node(page, 'file::org/alpha/src/other.py')).not.toHaveAttribute('data-change', /.*/);

  // The two files the drawing had no node for are drawn beside their folders.
  await expect(node(page, 'file::org/alpha/.github/workflows/check.yml')).toHaveAttribute('data-change-status', 'added', { timeout: SETTLED });
  await expect(node(page, 'file::org/alpha/old.db')).toHaveAttribute('data-change-status', 'removed');
  await expect(node(page, 'dir::org/alpha/.github/workflows')).not.toHaveAttribute('data-change', /.*/);
  await expect(page.locator('g.graph-node')).toHaveCount(10);
  await expect(page.locator('[data-change-on]')).toHaveCount(1);
  expect(Number(await node(page, 'gate.untouched').evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(0.5);
  expect(Number(await node(page, 'gate.request_for').evaluate((el) => getComputedStyle(el).opacity))).toBe(1);

  expect(stubs.asked).toEqual([ADDRESS]);
  expect(stubs.streamed).toEqual(['https://github.com/org/alpha']);

  // And the row says what was read, with what the canvas shows of it.
  await page.locator('.lm_tab', { hasText: 'Harness' }).click();
  const change = row(page, 'q-pull').locator('.harness__change');
  await expect(change).toHaveAttribute('data-on-canvas', 'yes');
  await expect(change.locator('.harness__change-summary')).toHaveText('The reader took the newest row for the first.');
  await expect(change.locator('.harness__change-size')).toHaveText('+12 −3 in 3 files');
  await expect(change.locator('.harness__change-standing'))
    .toHaveText('fix/oldest into main, 2 commits by pat, opened 2026-01-01. It can be merged, with its checks passed.');
  await expect(change.locator('.harness__change-file')).toHaveText([
    'src/gate.py — modified, +9 −1 — names request_for',
    '.github/workflows/check.yml — added, +3 −0',
    'old.db — removed, +0 −2',
  ]);
  await expect(change.locator('.harness__change-marks'))
    .toHaveText('on the canvas: 3 files marked, 1 symbol its patches name', { timeout: SETTLED });
  await expect(row(page, 'q-pull').locator('.harness__open-change')).toHaveText('draw what it changes again');
});

test('a pull request that cannot be read is its host\'s words with a way back, and the canvas is as it was', async ({ page }) => {
  // Mutation: hold the problem out of the row -- the sentence is absent.
  const stubs = await stub(page);
  stubs.down = true;
  await openHarness(page);
  await row(page, 'q-pull').locator('.harness__open-change').click();

  const problem = row(page, 'q-pull').locator('.harness-change__problem');
  await expect(problem).toBeVisible({ timeout: SETTLED });
  await expect(problem.locator('.harness-change__problem-what')).toHaveText('GitHub answered 404');
  await expect(page.locator('g.graph-node')).toHaveCount(0);
  expect(stubs.streamed).toEqual([]);
  await expect(row(page, 'q-pull').locator('.harness__change')).toHaveCount(0);

  stubs.down = false;
  await problem.locator('.harness-change__retry').click();
  await expect(node(page, 'file::org/alpha/src/gate.py')).toHaveAttribute('data-change', 'file', { timeout: SETTLED });
  await page.locator('.lm_tab', { hasText: 'Harness' }).click();
  await expect(row(page, 'q-pull').locator('.harness-change__problem')).toHaveCount(0);
});
