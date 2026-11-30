/**
 * The Harness panel and the run states on the canvas, end to end.
 *
 * The harness is a separate process this suite does not start, so what the
 * window's own API answers for it is stubbed at the route: `/harness/data`
 * with a reading, `/harness/tools` with a list, `/harness/instructions` and
 * `/harness/answers` with a standing and a reply, and `/topology/gjgf` with `fixtures/topology-alpha.json`,
 * which is what the real serializer returns for an invented payload. The
 * panel, the state actions, the join and the canvas extension all run as
 * shipped.
 *
 * Each test names the mutation it was seen to fail under.
 */

import type { Page, Request } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { dismissOnboardingModal } from './helpers';

const SETTLED = 20_000;
/** Read from `web/`, where the suite runs, as the other specs' fixtures are. */
const TOPOLOGY = 'tests/e2e/fixtures/topology-alpha.json';

const listing = (rows: unknown[], more = 0, floor = false) => ({
  rows, shown: rows.length, more, more_is_floor: floor, problem: '', remedy: '', where: 'http://harness',
});

/** A reading: alpha has a box in the fixture, beta has none. */
function reading(alpha: string) {
  return {
    runs: listing([{ id: 'run-1', tool_name: 'echo', status: 'success', created_at: '2026-01-01T00:00:01', duration_ms: 1, error: null }]),
    queue: listing([{
      id: 'ask-1', prompt: 'Act on the instruction: tidy alpha', status: 'pending',
      request_type: 'approval', options: ['approve', 'hold'], created_at: '2026-01-01T00:00:00',
      expires_at: '2026-01-01T00:10:00', project: 'alpha', instruction_id: 'ins-1', spend: null,
    }], 7),
    instructions: listing([{
      id: 'ins-1', text: 'tidy alpha', project: 'alpha', status: 'asking', source: 'typed',
      runtime: 'local', updated_at: '2026-01-01T00:00:01', outcome_text: null, exit_code: null,
    }]),
    states: [
      { project: 'alpha', state: alpha, because: `instruction ins-1 is ${alpha}` },
      { project: 'beta', state: 'failed', because: 'instruction ins-2 is failed' },
    ],
    unplaced: [{ what: 'tool runs', count: 1, why: 'a tool run names no project' }],
    caveat: 'a box\'s state comes from the newest instruction acted on for its project',
  };
}

const envelope = (results: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ status: 200, message: 'Success', results }),
});

async function stubTopology(page: Page): Promise<void> {
  await page.route('**/topology/available*', (route) => route.fulfill(envelope({
    topologies: [{ topology: 'alpha', caption: 'alpha', status: 'runs', boxes: 3, arrows: 2 }],
    encoding: [], layouts: ['Kamada Kawai'],
  })));
  await page.route('**/topology/gjgf*', (route) => route.fulfill({
    status: 200, contentType: 'application/json', path: TOPOLOGY,
  }));
}

async function openPanel(page: Page, label: RegExp, panelClass: string): Promise<void> {
  await page.locator('.gl-app-header__add-btn').click();
  await page.locator('.gl-add-panel-menu__item', { hasText: label }).click();
  await page.locator(panelClass).waitFor({ state: 'visible' });
}

async function drawAlpha(page: Page): Promise<void> {
  await openPanel(page, /^Topology$/, '.gl-panel--topology');
  await page.locator('.topology__chip', { hasText: /^alpha$/ }).click();
  await expect(page.locator('g.graph-node[data-node-id="subject"]')).toHaveCount(1, { timeout: SETTLED });
}

const node = (page: Page, id: string) => page.locator(`g.graph-node[data-node-id="${id}"]`);

test('a state marks every box that names its project, and a project with no box is said', async ({ page }) => {
  // Mutations: return `unmatched: []` from `joinStates` -- beta's row loses its
  // sentence; skip `setAttribute` in `RunStateExtension.apply` -- no box is marked.
  await stubTopology(page);
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(reading('active'))));
  await page.goto('/');
  await dismissOnboardingModal(page);

  await drawAlpha(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  const panel = page.locator('.gl-panel--harness');

  const alpha = panel.locator('.harness__state[data-project="alpha"]');
  await expect(alpha).toHaveAttribute('data-run-state', 'active', { timeout: SETTLED });
  await expect(alpha).toHaveAttribute('data-on-canvas', 'yes');
  await expect(alpha).toContainText('instruction ins-1 is active');

  const beta = panel.locator('.harness__state[data-project="beta"]');
  await expect(beta).toHaveAttribute('data-on-canvas', 'no');
  await expect(beta.locator('.harness__unmatched')).toHaveText('no box drawn names this project');

  // Both boxes whose address names alpha, and not the one with no address.
  await expect(node(page, 'subject')).toHaveAttribute('data-run-state', 'active');
  await expect(node(page, 'r0')).toHaveAttribute('data-run-state', 'active');
  await expect(node(page, 'gate')).not.toHaveAttribute('data-run-state', /.*/);
  // One ring on each marked box and none on the other.
  await expect(node(page, 'subject').locator('.run-state-ring')).toHaveCount(1);
  await expect(node(page, 'r0').locator('.run-state-ring')).toHaveCount(1);
  await expect(node(page, 'gate').locator('.run-state-ring')).toHaveCount(0);

  await expect(panel.locator('.harness__unplaced')).toHaveText('tool runs lighting no box: 1. Why: a tool run names no project.');
});

test('the queue says how many rows the harness holds beyond the ones shown', async ({ page }) => {
  // Mutation: return '' from `heldBack` -- the sentence is absent.
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(reading('active'))));
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');

  const queue = page.locator('[data-harness-list="queue"]');
  await expect(queue.locator('[data-ask="ask-1"]')).toContainText('tidy alpha', { timeout: SETTLED });
  await expect(queue.locator('.harness__more')).toHaveText(/^7 more the harness holds/);
  await expect(page.locator('[data-harness-list="runs"] .harness__more')).toHaveCount(0);
});

test('a newer reading moves the mark, and a drawing made after a reading is marked', async ({ page }) => {
  // Mutations: drop the interval in the panel's `oncreate` -- the mark stays
  // `active`; drop the extension from `_mountRad` -- the fresh drawing is bare.
  let asked = 0;
  await stubTopology(page);
  await page.route('**/harness/data*', (route) => {
    asked += 1;
    return route.fulfill(envelope(reading(asked === 1 ? 'active' : 'success')));
  });
  await page.goto('/');
  await dismissOnboardingModal(page);

  // The reading first, with nothing drawn that names alpha.
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  const alpha = page.locator('.harness__state[data-project="alpha"]');
  await expect(alpha).toHaveAttribute('data-on-canvas', 'no', { timeout: SETTLED });

  // Then the drawing: marked as it arrives, from the reading already held.
  await drawAlpha(page);
  await expect(node(page, 'subject')).toHaveAttribute('data-run-state', /active|success/);

  // And the next reading moves it.
  await expect(node(page, 'subject')).toHaveAttribute('data-run-state', 'success', { timeout: SETTLED });
  await expect(node(page, 'r0')).toHaveAttribute('data-run-state', 'success');
  expect(asked).toBeGreaterThan(1);
});

test('a harness that is not answering is a sentence with a way back, and marks nothing', async ({ page }) => {
  // Mutation: never render the panel's `ProblemView` -- the panel shows no
  // problem and no way back.
  await stubTopology(page);
  await page.route('**/harness/data*', (route) => route.fulfill(envelope({
    unreachable: true,
    problem: 'nothing is answering at http://127.0.0.1:3141',
    remedy: 'start it with `uv run qm dashboard --start harness`',
    where: 'http://127.0.0.1:3141/v1/invocations?limit=500',
  })));
  await page.goto('/');
  await dismissOnboardingModal(page);
  await drawAlpha(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');

  const problem = page.locator('.harness__problem');
  await expect(problem).toBeVisible({ timeout: SETTLED });
  await expect(problem).toHaveAttribute('data-kind', 'unreachable');
  await expect(problem).toContainText('dashboard --start harness');
  await expect(page.locator('.harness__retry')).toBeVisible();
  await expect(page.locator('.gl-panel--harness .harness__state')).toHaveCount(0);
  await expect(node(page, 'subject')).not.toHaveAttribute('data-run-state', /.*/);
});

const TAKEN = { available: true, way_in: 'page', problem: '', remedy: '', where: '/harness/instructions' };

/**
 * Stand in for `/harness/instructions`: the standing on GET, `answer` on POST.
 * A POST is answered after `afterMs`, so a second press lands while the first
 * is still out, and `answered` is told when each answer left.
 */
async function stubInstruct(
  page: Page, standing: unknown, answer: unknown, posted: Request[],
  afterMs = 0, answered: (at: number) => void = () => undefined,
): Promise<void> {
  await page.route('**/harness/instructions', async (route) => {
    if (route.request().method() === 'POST') {
      posted.push(route.request());
      await new Promise((resolve) => setTimeout(resolve, afterMs));
      answered(Date.now());
      return route.fulfill(envelope(answer));
    }
    return route.fulfill(envelope(standing));
  });
}

const ANSWERED_HERE = { available: true, problem: '', remedy: '', where: '/harness/answers' };

/**
 * Stand in for `/harness/answers`: the standing on GET, `reply` on POST. A
 * POST is replied to after `afterMs`, so a second press lands while the first
 * is still out, and `replied` is told when each reply left.
 */
async function stubAnswer(
  page: Page, standing: unknown, reply: unknown, posted: Request[],
  afterMs = 0, replied: (at: number) => void = () => undefined,
): Promise<void> {
  await page.route('**/harness/answers', async (route) => {
    if (route.request().method() === 'POST') {
      posted.push(route.request());
      await new Promise((resolve) => setTimeout(resolve, afterMs));
      replied(Date.now());
      return route.fulfill(envelope(reply));
    }
    return route.fulfill(envelope(standing));
  });
}

const ask = (id: string, more: Record<string, unknown> = {}) => ({
  id, prompt: `Is ${id} one to act on?`, status: 'pending', request_type: 'approval',
  options: ['accept', 'reject', 'later'], created_at: '2026-01-01T00:00:00',
  expires_at: '2026-01-02T00:00:00', project: null, instruction_id: null, spend: null, ...more,
});

/** A reading whose queue is these questions and nothing else of note. */
const held = (...asks: unknown[]) => ({ ...reading('active'), queue: listing(asks) });

test('unpressed the panel sends only GET, and its controls are the ones its two writes need', async ({ page }) => {
  // Mutations: add a control to a tool's row in `harness_panel.ts` -- the count
  // fails; post on load -- the GET-only line fails; offer an answer with no name
  // typed -- the disabled line fails.
  const sent: Request[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/harness')) sent.push(request);
  });
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(reading('active'))));
  await page.route('**/harness/tools*', (route) => route.fulfill(envelope(TOOLS)));
  await stubInstruct(page, TAKEN, {}, []);
  await stubAnswer(page, ANSWERED_HERE, {}, []);
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');

  const panel = page.locator('.gl-panel--harness');
  await expect(panel.locator('[data-ask="ask-1"]')).toBeVisible({ timeout: SETTLED });
  await expect(panel.locator('.harness__answer-name')).toHaveCount(1, { timeout: SETTLED });
  await expect(panel.locator('.harness__tool')).toHaveCount(2, { timeout: SETTLED });
  // The form is drawn before anything is counted: a count taken first passes on an empty panel.
  await expect(panel.locator('form.harness__instruct')).toHaveCount(1, { timeout: SETTLED });
  const controls = 'button, input, select, textarea, a[href]';
  // Outside the form: the control that reads the tools again, and the address they were read from.
  // Over the lists: the control that draws the queue, and the one that follows it.
  await expect(panel.locator(controls)).toHaveCount(10);
  await expect(panel.locator('[data-harness-list="queue-drawing"]').locator(controls)).toHaveCount(2);
  await expect(panel.locator('form.harness__instruct').locator(controls)).toHaveCount(3);
  await expect(panel.locator('[data-harness-list="tools"]').locator(controls)).toHaveCount(2);
  await expect(panel.locator('.harness__tool').locator(controls)).toHaveCount(0);
  // Under the questions: the name, and a button for each option of the one question held.
  const queue = panel.locator('[data-harness-list="queue"]');
  await expect(queue.locator(controls)).toHaveCount(3);
  await expect(queue.locator('.harness__answer-name')).toHaveValue('');
  await expect(queue.locator('[data-ask="ask-1"] .harness__answer')).toHaveText(['approve', 'hold']);
  for (const button of await queue.locator('.harness__answer').all()) await expect(button).toBeDisabled();
  await expect(queue.locator('.harness__answer-needs')).toContainText('No name is filled in');
  await expect(panel.locator('.harness__answer-where')).toContainText('qmcp human respond');

  expect(sent.length).toBeGreaterThan(0);
  expect(sent.filter((request) => request.method() !== 'GET')).toEqual([]);
});

test('an instruction typed in the panel is posted once, and the harness\'s row is shown', async ({ page }) => {
  // Mutations: drop `sending` from `sendable` -- a double press posts twice;
  // send `{ text, project }` always -- a blank project is stated; skip `ask()` after a
  // recorded outcome -- no list is read as the answer arrives; keep `typed` -- the text stays.
  const posted: Request[] = [];
  const readAt: number[] = [];
  let answeredAt = 0;
  await page.route('**/harness/data*', (route) => {
    readAt.push(Date.now());
    return route.fulfill(envelope(reading('active')));
  });
  await stubInstruct(page, TAKEN, {
    recorded: true, where: 'http://harness/v1/instructions',
    instruction: { id: 'ins-9', text: 'draw the gallery', project: 'codecartographer', status: 'recorded', source: 'page' },
  }, posted, 400, (at) => { answeredAt = at; });
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  const panel = page.locator('.gl-panel--harness');
  const send = panel.locator('.harness__instruct-send');

  await expect(send).toBeDisabled({ timeout: SETTLED });
  await panel.locator('.harness__instruct-text').fill('draw the gallery');
  await expect(send).toBeEnabled();
  await send.dblclick();

  const outcome = panel.locator('.harness__instruct-outcome');
  await expect(outcome).toHaveAttribute('data-kind', 'recorded', { timeout: SETTLED });
  await expect(outcome).toHaveText('the harness recorded ins-9 for codecartographer, status recorded. Nothing ran.');
  expect(posted.length).toBe(1);
  expect(posted[0].postDataJSON()).toEqual({ text: 'draw the gallery' });
  await expect(panel.locator('.harness__instruct-text')).toHaveValue('');
  // The lists are read as the answer arrives, not at the next interval: the
  // panel reads every POLL_MS, so a read inside this window by chance is rare.
  await expect.poll(() => readAt.some((at) => at >= answeredAt && at <= answeredAt + 600), { timeout: 2_000 }).toBe(true);
  await expect(panel.locator('.harness__instruct-what')).toContainText('runs nothing');
});

test('a stated project is posted, and a refusal keeps the text and shows the harness\'s words', async ({ page }) => {
  // Mutations: drop the project from the post -- the harness guesses from the text;
  // clear `typed` on every outcome -- a refused instruction has to be typed again.
  const posted: Request[] = [];
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(reading('active'))));
  await stubInstruct(page, TAKEN, {
    available: false, refused: true, problem: 'the harness refused: 422 no such project', remedy: '',
    where: 'http://harness/v1/instructions',
  }, posted);
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  const panel = page.locator('.gl-panel--harness');

  await panel.locator('.harness__instruct-text').fill('draw the gallery');
  await panel.locator('.harness__instruct-project').fill('nowhere');
  await panel.locator('.harness__instruct-send').click();

  const outcome = panel.locator('.harness__instruct-outcome');
  await expect(outcome).toHaveAttribute('data-kind', 'refused', { timeout: SETTLED });
  await expect(outcome).toHaveText('the harness refused: 422 no such project');
  expect(posted[0].postDataJSON()).toEqual({ text: 'draw the gallery', project: 'nowhere' });
  await expect(panel.locator('.harness__instruct-text')).toHaveValue('draw the gallery');
});

test('where an instruction is not taken, the panel says where one is given and offers no form', async ({ page }) => {
  // Mutation: render the form whatever the standing says -- a reader on another
  // machine is offered a press the API refuses.
  const posted: Request[] = [];
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(reading('active'))));
  await stubInstruct(page, {
    available: false, refused: true,
    problem: 'an instruction is not taken here: the request came from another machine',
    remedy: 'give it in a terminal: `qmcp instruct "<what should be done>"`', where: '/harness/instructions',
  }, {}, posted);
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  const panel = page.locator('.gl-panel--harness');

  await expect(panel.locator('.harness__instruct-away')).toContainText('another machine', { timeout: SETTLED });
  await expect(panel.locator('.harness__instruct-away')).toContainText('qmcp instruct');
  await expect(panel.locator('.harness__instruct')).toHaveCount(0);
  expect(posted.length).toBe(0);
});

const TOOLS = {
  where: 'http://harness/v1/tools',
  tools: [
    { name: 'weigh', says: 'Weigh a parcel.', cut: false, takes: [
      { name: 'parcel', type: 'string', required: true, says: 'Which parcel, by its label' },
      { name: 'unit', type: 'string or null', required: false, says: '' }] },
    { name: 'count', says: 'Count what is on the shelf, and the rest is cut…', cut: true, takes: [] },
  ],
  count: 2, more: 0,
};

async function openHarness(page: Page, tools: () => unknown): Promise<void> {
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(reading('active'))));
  await page.route('**/harness/tools*', (route) => route.fulfill(envelope(tools())));
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
}

test('the tools the harness offers are listed, each with what it says and what it takes', async ({ page }) => {
  // Mutations: leave what a tool takes out of its row; say nothing of a tool
  // that takes nothing; show a description cut short as whole.
  await openHarness(page, () => TOOLS);
  const section = page.locator('.gl-panel--harness [data-harness-list="tools"]');
  await expect(section.locator('.harness__tools')).toHaveText('the harness offers 2 tools', { timeout: SETTLED });
  await expect(section.locator('.harness__tool')).toHaveCount(2);
  const weigh = section.locator('[data-tool="weigh"]');
  await expect(weigh.locator('.harness__tool-says')).toHaveText('Weigh a parcel.');
  await expect(weigh.locator('.harness__takes')).toHaveCount(2);
  await expect(weigh.locator('[data-takes="parcel"]')).toHaveText('parcel · string · required — Which parcel, by its label');
  await expect(weigh.locator('[data-takes="unit"]')).toHaveText('unit · string or null · optional');
  const count = section.locator('[data-tool="count"]');
  await expect(count.locator('.harness__takes-nothing')).toHaveText('takes nothing');
  await expect(count.locator('.harness__tool-says')).toContainText('(cut short)');
  await expect(weigh.locator('.harness__tool-says')).not.toContainText('(cut short)');
  await expect(section.locator('.harness__tools-where')).toHaveAttribute('href', 'http://harness/v1/tools');
});

test('the tools are read once and on asking, a list that fails is its sentence, and nothing runs a tool', async ({ page }) => {
  // Mutations: read the tools on every reading of the harness; show an empty
  // list for a problem -- a harness that cannot answer offers nothing; leave
  // the way back out.
  const sent: Request[] = [];
  page.on('request', (request) => { if (/\/harness\//.test(request.url())) sent.push(request); });
  let answer: unknown = { unreachable: true, problem: 'nothing is answering at the harness', remedy: 'start it', where: 'http://harness/v1/tools' };
  await page.clock.install();
  await openHarness(page, () => answer);
  const section = page.locator('.gl-panel--harness [data-harness-list="tools"]');
  const problem = section.locator('.harness-tools__problem');
  await expect(problem).toContainText('nothing is answering at the harness', { timeout: SETTLED });
  await expect(problem).toContainText('No tool is listed.');
  await expect(section.locator('.harness__tool')).toHaveCount(0);
  await expect(section.locator('.harness__tools')).toHaveCount(0);

  await page.clock.runFor(11_000);
  const asked = () => sent.filter((request) => /\/harness\/tools/.test(request.url())).length;
  expect(asked()).toBe(1);

  answer = TOOLS;
  await problem.locator('button').click();
  await expect(section.locator('.harness__tool')).toHaveCount(2, { timeout: SETTLED });
  await expect(problem).toHaveCount(0);
  expect(asked()).toBe(2);
  await section.locator('.harness__tools-again').click();
  await expect.poll(asked).toBe(3);
  expect(sent.filter((request) => request.method() !== 'GET')).toEqual([]);
  await expect(section.locator('button')).toHaveCount(1);
});

test('an answer pressed is posted once under the name typed, and the question leaves the list', async ({ page }) => {
  // Mutations: drop `answering` from `answerable` -- a double press posts twice; send
  // no `answered_by` -- the answer names nobody; skip `ask()` after an answer -- the
  // row stays until the interval; leave the other rows' buttons live while one is out.
  const posted: Request[] = [];
  const readAt: number[] = [];
  let repliedAt = 0;
  await page.route('**/harness/data*', (route) => {
    readAt.push(Date.now());
    return route.fulfill(envelope(repliedAt ? held(ask('ask-2')) : held(ask('ask-1'), ask('ask-2'))));
  });
  await stubAnswer(page, ANSWERED_HERE, {
    answered: true, where: 'http://harness/v1/human/responses',
    response: { id: 'res-1', request_id: 'ask-1', response: 'accept', responded_by: 'Pat Example' },
  }, posted, 400, (at) => { repliedAt = at; });
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  const queue = page.locator('.gl-panel--harness [data-harness-list="queue"]');
  const accept = queue.locator('[data-ask="ask-1"] [data-answer="accept"]');

  await expect(accept).toBeDisabled({ timeout: SETTLED });
  await queue.locator('.harness__answer-name').fill('Pat Example');
  await expect(accept).toBeEnabled();
  await accept.dblclick();
  await expect(queue.locator('[data-ask="ask-2"] [data-answer="reject"]')).toBeDisabled();

  const outcome = queue.locator('.harness__answer-outcome');
  await expect(outcome).toHaveAttribute('data-kind', 'answered', { timeout: SETTLED });
  await expect(outcome).toHaveText('the harness recorded accept for ask-1, given by Pat Example.');
  expect(posted.length).toBe(1);
  expect(posted[0].postDataJSON()).toEqual({ request_id: 'ask-1', response: 'accept', answered_by: 'Pat Example' });
  // The list is read as the reply arrives, not at the next interval.
  await expect.poll(() => readAt.some((at) => at >= repliedAt && at <= repliedAt + 600), { timeout: 2_000 }).toBe(true);
  await expect(queue.locator('[data-ask="ask-1"]')).toHaveCount(0);
  await expect(queue.locator('[data-ask="ask-2"] [data-answer="reject"]')).toBeEnabled();
});

test('the name typed lasts for the page and no longer, and a question answered elsewhere leaves without a press', async ({ page }) => {
  // Mutations: hold the name in the panel's own closure -- a panel closed and
  // opened again asks for it again; keep it in the browser's storage -- a page
  // loaded again answers under a name nobody typed there; drop the panel's
  // interval -- a question answered at another surface stays.
  let asked = 0;
  const posted: Request[] = [];
  await page.route('**/harness/data*', (route) => {
    asked += 1;
    return route.fulfill(envelope(asked === 1 ? held(ask('ask-1'), ask('ask-2')) : held(ask('ask-2'))));
  });
  await stubAnswer(page, ANSWERED_HERE, {}, posted);
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  const queue = page.locator('.gl-panel--harness [data-harness-list="queue"]');

  await expect(queue.locator('[data-ask="ask-1"]')).toHaveCount(1, { timeout: SETTLED });
  await queue.locator('.harness__answer-name').fill('Pat Example');
  await expect(queue.locator('[data-ask="ask-1"]')).toHaveCount(0, { timeout: SETTLED });
  await expect(queue.locator('[data-ask="ask-2"]')).toHaveCount(1);
  expect(posted.length).toBe(0);

  // Closed in the dock and opened again, the panel still has the name.
  await page.locator('.lm_tab', { hasText: 'Harness' }).locator('.lm_close_tab').click();
  await expect(page.locator('.gl-panel--harness')).toHaveCount(0);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  await expect(queue.locator('.harness__answer-name')).toHaveValue('Pat Example', { timeout: SETTLED });
  await expect(queue.locator('.harness__answer-needs')).toHaveCount(0);

  // Loaded again, the page has none, and the browser was given nothing to keep.
  await page.reload();
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  await expect(queue.locator('.harness__answer-name')).toHaveValue('', { timeout: SETTLED });
  await expect(queue.locator('.harness__answer-needs')).toHaveCount(1);
  expect(await page.evaluate(() => Object.keys(window.localStorage).filter((key) => /answer/i.test(key)))).toEqual([]);
});

test('a refused answer is the harness\'s words with what to make of them, and the list is read again', async ({ page }) => {
  // Mutations: show `answered` for every reply -- a refusal reads as taken; read
  // the list only after an answer taken -- a question answered elsewhere stays offered.
  const posted: Request[] = [];
  const readAt: number[] = [];
  let repliedAt = 0;
  await page.route('**/harness/data*', (route) => {
    readAt.push(Date.now());
    return route.fulfill(envelope(held(ask('ask-1'))));
  });
  await stubAnswer(page, ANSWERED_HERE, {
    available: false, refused: true, problem: 'the harness refused: 409 Request has already been responded to',
    remedy: 'it is answered already, here or at another surface', where: 'http://harness/v1/human/responses',
  }, posted, 300, (at) => { repliedAt = at; });
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  const queue = page.locator('.gl-panel--harness [data-harness-list="queue"]');

  await queue.locator('.harness__answer-name').fill('Pat Example');
  await queue.locator('[data-ask="ask-1"] [data-answer="later"]').click();
  const outcome = queue.locator('.harness__answer-outcome');
  await expect(outcome).toHaveAttribute('data-kind', 'refused', { timeout: SETTLED });
  await expect(outcome).toHaveText(
    'the harness refused: 409 Request has already been responded to — it is answered already, here or at another surface');
  expect(posted[0].postDataJSON()).toEqual({ request_id: 'ask-1', response: 'later', answered_by: 'Pat Example' });
  await expect.poll(() => readAt.some((at) => at >= repliedAt && at <= repliedAt + 600), { timeout: 2_000 }).toBe(true);
});

test('a question that lists no options takes a typed answer, and one not held takes none', async ({ page }) => {
  // Mutations: offer nothing where a question lists no options -- it can only be
  // answered in a terminal; offer an answer on a row the harness no longer holds.
  const posted: Request[] = [];
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(held(
    ask('ask-1', { options: null, request_type: 'input' }), ask('ask-2', { status: 'responded' })))));
  await stubAnswer(page, ANSWERED_HERE, {
    answered: true, where: 'http://harness/v1/human/responses',
    response: { id: 'res-2', request_id: 'ask-1', response: 'next week', responded_by: 'Pat Example' },
  }, posted);
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  const queue = page.locator('.gl-panel--harness [data-harness-list="queue"]');
  const row = queue.locator('[data-ask="ask-1"]');

  await expect(row.locator('.harness__answer-text')).toHaveCount(1, { timeout: SETTLED });
  await expect(queue.locator('[data-ask="ask-2"]')).toHaveCount(1);
  await expect(queue.locator('[data-ask="ask-2"]').locator('button, input')).toHaveCount(0);
  await queue.locator('.harness__answer-name').fill('Pat Example');
  await expect(row.locator('.harness__answer')).toBeDisabled();
  await row.locator('.harness__answer-text').fill('next week');
  await row.locator('.harness__answer').click();
  await expect(queue.locator('.harness__answer-outcome')).toHaveAttribute('data-kind', 'answered', { timeout: SETTLED });
  expect(posted.map((request) => request.postDataJSON())).toEqual([
    { request_id: 'ask-1', response: 'next week', answered_by: 'Pat Example' }]);
});

test('where an answer is not taken, the panel says where one is given and offers no control', async ({ page }) => {
  // Mutation: draw the controls whatever the standing says -- a reader on another
  // machine is offered a press the API refuses.
  const posted: Request[] = [];
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(held(ask('ask-1')))));
  await stubAnswer(page, {
    available: false, refused: true,
    problem: 'an answer is not taken here: the request came from another machine',
    remedy: 'give it in a terminal: `qmcp human respond <id> <option>`', where: '/harness/answers',
  }, {}, posted);
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');
  const queue = page.locator('.gl-panel--harness [data-harness-list="queue"]');

  await expect(queue.locator('.harness__answer-away')).toContainText('another machine', { timeout: SETTLED });
  await expect(queue.locator('.harness__answer-away')).toContainText('qmcp human respond');
  await expect(queue.locator('[data-ask="ask-1"]')).toHaveCount(1);
  await expect(queue.locator('button, input')).toHaveCount(0);
  expect(posted.length).toBe(0);
});


test('the questions stand under the queue\'s controls, and the canvas\'s states under the questions', async ({ page }) => {
  // Mutation: draw the states above the questions -- a person who opens the
  // panel to answer finds the name field and the rows below the fold.
  await page.route('**/harness/data*', (route) => route.fulfill(envelope(reading('active'))));
  await page.route('**/harness/tools*', (route) => route.fulfill(envelope(TOOLS)));
  await stubAnswer(page, ANSWERED_HERE, {}, []);
  await page.goto('/');
  await dismissOnboardingModal(page);
  await openPanel(page, /^Harness$/, '.gl-panel--harness');

  const panel = page.locator('.gl-panel--harness');
  await expect(panel.locator('.harness__answer-name')).toHaveCount(1, { timeout: SETTLED });
  await expect(panel.locator('.harness__tool')).toHaveCount(2, { timeout: SETTLED });
  const order = await panel.locator('[data-harness-list]').evaluateAll(
    (sections) => sections.map((section) => section.getAttribute('data-harness-list')));
  expect(order).toEqual(['queue-drawing', 'queue', 'states', 'instructions', 'runs', 'tools']);
});
