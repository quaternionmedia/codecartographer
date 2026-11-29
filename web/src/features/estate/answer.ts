/**
 * What the window says about an answer a person gave to a held question.
 *
 * The window's API relays the answer to the harness under the name typed.
 * Four things can come back and each sends a reader somewhere else: this
 * window's own API not answering, the harness not answering, the answer
 * refused (by the harness, or because the window does not relay this one),
 * and the harness's row. `answerOutcome` tells them apart from the unwrapped
 * `results`.
 *
 * The name is the person's and is never filled in: `answerable` is false
 * without one.
 *
 * Pure: no DOM and no request, so `web/tests/pure/answer.test.mjs` runs
 * every branch under node.
 */

export interface AnswerProblem {
  kind: 'api-down' | 'unreachable' | 'refused';
  /** What is wrong, in a sentence. */
  problem: string;
  /** What the reader can do about it, or empty. */
  remedy: string;
  /** The URL that was tried. */
  where: string;
}

export type AnswerOutcome =
  | AnswerProblem
  | { kind: 'answered'; response: Record<string, unknown>; where: string };

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

const API_DOWN = 'the front end could not reach its own API';
const API_REMEDY = 'check that the codecarto server is running';

/** Decide what the API's answer to a posted answer was. */
export function answerOutcome(found: unknown, url: string): AnswerOutcome {
  if (found === null || found === undefined || typeof found !== 'object') {
    return { kind: 'api-down', problem: API_DOWN, remedy: API_REMEDY, where: url };
  }
  const doc = found as Record<string, unknown>;
  const response = doc.response;
  if (doc.answered === true && response !== null && typeof response === 'object') {
    return { kind: 'answered', response: response as Record<string, unknown>, where: text(doc.where) || url };
  }
  return {
    kind: doc.unreachable === true ? 'unreachable' : 'refused',
    problem: text(doc.problem) || 'the answer was not taken, and the reply did not say why',
    remedy: text(doc.remedy),
    where: text(doc.where) || url,
  };
}

/** Whether the harness still holds a question for an answer. */
export function isHeld(row: Record<string, unknown>): boolean {
  return row.status === 'pending' && text(row.id) !== '';
}

/** The answers a question offers, as the harness listed them; none when it takes any. */
export function optionsOf(row: Record<string, unknown>): string[] {
  const options = row.options;
  if (!Array.isArray(options)) return [];
  return options.filter((option): option is string => typeof option === 'string' && option.length > 0);
}

/** Whether a press would send: a name, an answer, and no answer under way. */
export function answerable(name: string, response: string, sending: boolean): boolean {
  return !sending && name.trim().length > 0 && response.trim().length > 0;
}

/** Why the controls are not offered yet, or empty when they are. */
export function nameNeeded(name: string): string {
  return name.trim().length > 0 ? '' : 'Type the name answers are given under. No name is filled in.';
}

/** The harness's row for an answer, as one sentence. */
export function answeredShown(response: Record<string, unknown>): string {
  const said = text(response.response) || 'an answer the harness did not repeat';
  const asked = text(response.request_id) || 'a question it did not name';
  const by = text(response.responded_by);
  return `the harness recorded ${said} for ${asked}${by ? `, given by ${by}` : ', naming nobody'}.`;
}
