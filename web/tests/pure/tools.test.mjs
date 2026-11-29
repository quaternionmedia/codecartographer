/**
 * How the Harness panel words the tools the harness offers.
 *
 * Each test names the mutation it was seen to fail under.
 *
 *   npm run test:pure
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { takesShown, toolsMoreShown, toolsShown } from '../../dist-pure/features/estate/tools.js';

test('the tools are counted, and offering none is said as that', () => {
  // Mutation: say `0 tools` of a harness that offers none.
  assert.equal(toolsShown(0), 'the harness offers no tool');
  assert.equal(toolsShown(1), 'the harness offers 1 tool');
  assert.equal(toolsShown(20), 'the harness offers 20 tools');
});

test('what a tool takes says its name, its type when stated, whether it is required, and the schema\'s words', () => {
  // Mutations: say `required` of every property; leave the schema's words
  // out; leave a gap where the schema states no type.
  assert.equal(takesShown({ name: 'parcel', type: 'string', required: true, says: 'Which parcel' }),
    'parcel · string · required — Which parcel');
  assert.equal(takesShown({ name: 'unit', type: 'string or null', required: false, says: '' }),
    'unit · string or null · optional');
  assert.equal(takesShown({ name: 'tare', type: '', required: false, says: '' }), 'tare · optional');
});

test('a list of tools cut short says how many are held back', () => {
  // Mutation: say `0 more`.
  assert.equal(toolsMoreShown(0), '');
  assert.equal(toolsMoreShown(4), '4 more the harness offers are not listed here.');
});
