/**
 * What the window says about an answer given to a held question in it.
 *
 * Each test names the mutation it was seen to fail under.
 *
 *   npm run test:pure
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  answerOutcome, answerable, answeredShown, isHeld, nameNeeded, optionsOf,
} from '../../dist-pure/features/estate/answer.js';

const URL = 'http://window/harness/answers';
const ROW = { id: 'res-1', request_id: 'ask-1', response: 'accept', responded_by: 'Pat Example' };

test('the harness\'s row is an answer taken', () => {
  // Mutation: return `refused` for every reply -- an answer taken reads as lost.
  const found = answerOutcome({ answered: true, response: ROW, where: 'http://harness/v1/human/responses' }, URL);
  assert.equal(found.kind, 'answered');
  assert.deepEqual(found.response, ROW);
  assert.equal(found.where, 'http://harness/v1/human/responses');
});

test('answered with no row is not called answered', () => {
  // Mutation: trust `answered` alone -- the panel prints a row that is not there.
  assert.equal(answerOutcome({ answered: true }, URL).kind, 'refused');
  assert.equal(answerOutcome({ answered: true, response: null }, URL).kind, 'refused');
});

test('no reply is this window\'s own API being down', () => {
  // Mutation: read a missing reply as a refusal -- the reader is sent to the harness.
  for (const nothing of [null, undefined, 'a string']) {
    const found = answerOutcome(nothing, URL);
    assert.equal(found.kind, 'api-down');
    assert.match(found.problem, /own API/);
    assert.equal(found.where, URL);
  }
});

test('a harness that is down and a harness that said no are told apart', () => {
  // Mutation: call every problem `refused` -- a harness that is down reads as one that said no.
  const down = answerOutcome({ unreachable: true, problem: 'nothing is answering', remedy: 'start it', where: 'w' }, URL);
  assert.deepEqual(down, { kind: 'unreachable', problem: 'nothing is answering', remedy: 'start it', where: 'w' });
  const no = answerOutcome({ refused: true, problem: 'the harness refused: 409 already', remedy: '' }, URL);
  assert.deepEqual(no, { kind: 'refused', problem: 'the harness refused: 409 already', remedy: '', where: URL });
});

test('a refusal that says nothing still says something', () => {
  // Mutation: show the empty problem -- the line under the list is blank.
  assert.match(answerOutcome({ refused: true }, URL).problem, /did not say why/);
});

test('a question is held while it is pending and has an id', () => {
  // Mutations: offer an answer on every row -- an answered row takes a press the
  // harness refuses; offer one on a row with no id -- the press names no question.
  assert.equal(isHeld({ id: 'ask-1', status: 'pending' }), true);
  assert.equal(isHeld({ id: 'ask-1', status: 'responded' }), false);
  assert.equal(isHeld({ id: 'ask-1', status: 'expired' }), false);
  assert.equal(isHeld({ id: '', status: 'pending' }), false);
  assert.equal(isHeld({ status: 'pending' }), false);
});

test('the options are the harness\'s, whole, and none means any answer', () => {
  // Mutations: trim an option -- an option that carries a space is refused as
  // another; keep what is not a word -- a button with no answer on it.
  assert.deepEqual(optionsOf({ options: ['accept', 'reject ', 'later'] }), ['accept', 'reject ', 'later']);
  assert.deepEqual(optionsOf({ options: ['accept', '', null, 3] }), ['accept']);
  assert.deepEqual(optionsOf({ options: null }), []);
  assert.deepEqual(optionsOf({}), []);
  assert.deepEqual(optionsOf({ options: 'accept' }), []);
});

test('a press sends only with a name, an answer and nothing under way', () => {
  // Mutations: drop the name -- an answer goes out that names nobody; drop
  // `sending` -- a second press is the harness's refusal of an answered question.
  assert.equal(answerable('Pat Example', 'accept', false), true);
  assert.equal(answerable('', 'accept', false), false);
  assert.equal(answerable('   ', 'accept', false), false);
  assert.equal(answerable('Pat Example', '  ', false), false);
  assert.equal(answerable('Pat Example', 'accept', true), false);
});

test('a name is asked for until one is typed, and none is offered', () => {
  // Mutation: return '' always -- the buttons are disabled with no word why.
  assert.match(nameNeeded(''), /No name is filled in/);
  assert.match(nameNeeded('  '), /Type the name/);
  assert.equal(nameNeeded('Pat Example'), '');
});

test('an answer taken is one sentence, and says when it names nobody', () => {
  // Mutations: leave the name out -- a reader cannot tell whose answer it was;
  // say nothing where the harness named nobody.
  assert.equal(answeredShown(ROW), 'the harness recorded accept for ask-1, given by Pat Example.');
  assert.equal(answeredShown({ request_id: 'ask-1', response: 'accept', responded_by: null }),
    'the harness recorded accept for ask-1, naming nobody.');
  assert.equal(answeredShown({}),
    'the harness recorded an answer the harness did not repeat for a question it did not name, naming nobody.');
});
