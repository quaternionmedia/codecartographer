/**
 * The harness's queue as the Harness panel says it and follows it.
 *
 *   npm run test:pure
 *
 * Each test names the mutation it was seen to fail under.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { QUEUE, queueFollowDue, queueFollowShown, queueShown } from '../../dist-pure/features/estate/queue.js';

test('the queue is drawn again when it is followed, drawn, changed and no drawing is out', () => {
  // Mutations: drop each of the five conditions in turn -- its line here fails.
  assert.equal(queueFollowDue(true, QUEUE, 'aaaa', 'bbbb', false), true);
  assert.equal(queueFollowDue(false, QUEUE, 'aaaa', 'bbbb', false), false);
  assert.equal(queueFollowDue(true, 'interactions', 'aaaa', 'bbbb', false), false);
  assert.equal(queueFollowDue(true, undefined, 'aaaa', 'bbbb', false), false);
  assert.equal(queueFollowDue(true, QUEUE, 'aaaa', 'aaaa', false), false);
  assert.equal(queueFollowDue(true, QUEUE, 'aaaa', 'bbbb', true), false);
});

test('a graph that does not say which list it was drawn from is not drawn again', () => {
  // Mutation: compare whatever the metadata holds -- a graph with no mark is
  // drawn again on every reading.
  assert.equal(queueFollowDue(true, QUEUE, undefined, 'bbbb', false), false);
  assert.equal(queueFollowDue(true, QUEUE, '', 'bbbb', false), false);
  assert.equal(queueFollowDue(true, QUEUE, 7, 'bbbb', false), false);
});

test('the counts are one sentence that says nothing of a state no question is in', () => {
  // Mutations: list every state -- "0 answered" appears; count one question
  // as "questions"; leave the questions that name no project unsaid.
  const counts = { questions: 10, waiting: 10, answered: 0, expired: 0, other: 0, projects: 4, unnamed: 0 };
  assert.equal(queueShown(counts), '10 questions under 4 projects: 10 waiting on a person');
  assert.equal(
    queueShown({ ...counts, waiting: 6, answered: 3, expired: 1, unnamed: 2 }),
    '10 questions under 4 projects: 6 waiting on a person, 3 answered, 1 expired. 2 name no project',
  );
  assert.equal(
    queueShown({ questions: 1, waiting: 0, answered: 0, expired: 0, other: 1, projects: 1, unnamed: 1 }),
    '1 question under 1 project: 1 in a state this window does not name. 1 names no project',
  );
});

test('a harness that holds no questions is said so, and so is a reading with no counts', () => {
  // Mutation: build the sentence from zeros -- "0 questions under 0 projects: ".
  const none = 'the harness holds no questions';
  assert.equal(queueShown({ questions: 0, waiting: 0, answered: 0, expired: 0, other: 0, projects: 0, unnamed: 0 }), none);
  assert.equal(queueShown(null), none);
  assert.equal(queueShown({}), none);
});

test('the hint says whether the drawing follows the harness', () => {
  // Mutation: return one sentence for both -- an unfollowed drawing reads as followed.
  assert.match(queueFollowShown(true), /drawn again when a question is added, answered or expires/);
  assert.match(queueFollowShown(false), /stays as drawn until it is drawn again/);
});
