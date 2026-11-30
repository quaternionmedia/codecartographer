/**
 * The harness's queue as the Harness panel says it and follows it.
 *
 * `/harness/queue` counts the questions the harness holds by what became of
 * each, and gives a mark that changes when a question is added, answered or
 * expires. `/harness/queue/gjgf` carries the same mark in its metadata, so a
 * graph on the canvas says which list it was drawn from.
 *
 * Pure: no DOM and no request, so `web/tests/pure/queue.test.mjs` asserts
 * every branch under node.
 *
 * What it cannot do: tell that an answer changed. The harness takes one
 * answer for a question, so the mark is of the questions and their states.
 */

/** `/harness/queue`'s `counts`. */
export interface QueueCounts {
  questions: number;
  waiting: number;
  answered: number;
  expired: number;
  other: number;
  projects: number;
  /** Questions that name no project and give no address in a repository. */
  unnamed: number;
}

/** `/harness/queue`. */
export interface QueueSummary {
  where: string;
  counts: QueueCounts;
  mark: string;
  may_hold_more: boolean;
}

/** The kind `/harness/queue/gjgf` gives its graph. */
export const QUEUE = 'queue';

const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

const some = (many: number, one: string, more: string): string => `${many} ${many === 1 ? one : more}`;

/**
 * Whether the queue on the canvas is drawn again for a reading: following is
 * ticked, the canvas holds the queue's graph, that graph says which list it
 * was drawn from, the harness now lists another, and no drawing is out.
 */
export function queueFollowDue(
  follow: boolean, kind: unknown, drawn: unknown, now: string, drawing: boolean,
): boolean {
  return follow && kind === QUEUE && typeof drawn === 'string' && drawn !== '' && drawn !== now && !drawing;
}

/** The counts as one sentence, with nothing said of a state no question is in. */
export function queueShown(counts: Partial<QueueCounts> | null | undefined): string {
  const questions = count(counts?.questions);
  if (questions === 0) return 'the harness holds no questions';
  const states = [
    [count(counts?.waiting), 'waiting on a person'],
    [count(counts?.answered), 'answered'],
    [count(counts?.expired), 'expired'],
    [count(counts?.other), 'in a state this window does not name'],
  ].filter(([many]) => many !== 0).map(([many, what]) => `${many} ${what}`);
  const unnamed = count(counts?.unnamed);
  return `${some(questions, 'question', 'questions')} under ${some(count(counts?.projects), 'project', 'projects')}`
    + `: ${states.join(', ')}`
    + (unnamed ? `. ${some(unnamed, 'names', 'name')} no project` : '');
}

/** What the hint under the button says of the drawn queue and the harness. */
export function queueFollowShown(follow: boolean): string {
  return follow
    ? 'While this panel is open, the queue is drawn again when a question is added, answered or expires.'
    : 'The drawing is the queue as read for it, and stays as drawn until it is drawn again.';
}
