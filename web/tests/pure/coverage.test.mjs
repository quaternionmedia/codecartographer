/**
 * How the Coverage panel words the harness's routes and what this window uses of them.
 *
 * Each test names the mutation it was seen to fail under.
 *
 *   npm run test:pure
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  UNREAD, UNWRITTEN, calledByShown, holesShown, leftOf, ofKind, routeShown, serverShown, surfaceNamed,
  surfaceShown, surfacesShown, usedShown, usesShown,
} from '../../dist-pure/features/estate/coverage.js';

const route = (method, path, kind, uses = []) => ({ method, path, summary: '', group: 'g', kind, uses });

test('the routes of one kind are kept in the order the document lists them', () => {
  // Mutations: keep every route -- a route in use is listed as not used;
  // sort by path -- the second of a kind comes first.
  const routes = [route('GET', '/v1/tools', UNREAD), route('POST', '/v1/a', UNWRITTEN), route('GET', '/v1/b', 'read'),
    route('GET', '/v1/a', UNREAD)];
  assert.deepEqual(ofKind(routes, UNREAD).map((found) => found.path), ['/v1/tools', '/v1/a']);
  assert.deepEqual(ofKind(routes, UNWRITTEN).map(routeShown), ['POST /v1/a']);
  assert.deepEqual(ofKind(undefined, UNREAD), []);
});

test('what is served and what is used are counted, and a count the document lacks is none', () => {
  // Mutations: add the routes not used into `in all`; print `undefined` for a count that is missing.
  assert.equal(usedShown({ served: 40, read: 16, written: 2, unread: 11, unwritten: 11 }),
    'the harness lists 40 routes; this window reads 16 and writes 2 of them, 18 in all');
  assert.equal(usedShown(undefined), 'the harness lists 0 routes; this window reads 0 and writes 0 of them, 0 in all');
});

test('the routes not used are counted by read and write, and none is said as none', () => {
  // Mutations: swap the two counts; say `0 it could read and 0 it could write` of a harness shown whole.
  assert.equal(holesShown({ unread: 11, unwritten: 3 }), 'not used by this window: 11 it could read and 3 it could write');
  assert.equal(holesShown({ unread: 0, unwritten: 0 }), 'this window reads or writes every route the harness lists');
  assert.equal(holesShown({ unread: 0, unwritten: 1 }), 'not used by this window: 0 it could read and 1 it could write');
});

test('each use of a route names this window\'s route and the panel by its label', () => {
  // Mutations: name the panel by its id; show the first use alone.
  const uses = [{ method: 'GET', route: '/harness/data', panel: 'harness-panel', label: 'Harness' },
    { method: 'GET', route: '/harness/interactions', panel: 'interactions-panel', label: 'Interactions' }];
  assert.equal(usesShown(uses), 'GET /harness/data · Harness; GET /harness/interactions · Interactions');
  assert.equal(usesShown([]), '');
});

test('the harness is named as it names itself, and not named when it does not', () => {
  // Mutations: print a version with no name; print `undefined` for a missing version.
  assert.equal(serverShown('A Harness', '9'), 'A Harness 9');
  assert.equal(serverShown('A Harness', undefined), 'A Harness');
  assert.equal(serverShown(undefined, '9'), '');
});

test('the surfaces that call the harness are counted, and what that leaves this window', () => {
  // Mutations: swap the two counts of surfaces; say `0 of the routes` of an estate this window covers.
  assert.equal(surfacesShown({ surfaces: 5, calling: 3, left: 10 }),
    '3 of 5 other surfaces call the harness; 10 of the routes they call are not used by this window');
  assert.equal(surfacesShown({ surfaces: 2, calling: 1, left: 0 }),
    '1 of 2 other surfaces call the harness; this window uses every route they call');
  assert.equal(surfacesShown(undefined), '0 of 0 other surfaces call the harness; this window uses every route they call');
});

test('a surface says what it calls and how much of that this window uses', () => {
  // Mutations: say `calls 0 of the harness's routes` of a surface that
  // calls none; leave the routes not used out; leave the unlisted out.
  assert.equal(surfaceShown({ calls: 13, shown: 7, left: 6, unlisted: 0 }),
    'calls 13 of the harness\'s routes; this window uses 7 of them; 6 it does not');
  assert.equal(surfaceShown({ calls: 3, shown: 3, left: 0, unlisted: 0 }),
    'calls 3 of the harness\'s routes; this window uses 3 of them');
  assert.equal(surfaceShown({ calls: 5, shown: 2, left: 2, unlisted: 1 }),
    'calls 5 of the harness\'s routes; this window uses 2 of them; 2 it does not; 1 this harness does not list');
  assert.equal(surfaceShown({ calls: 0 }), 'calls none of the harness\'s routes');
});

test('a surface is named by what the estate calls it and its repository', () => {
  // Mutation: name it by its repository alone.
  assert.equal(surfaceNamed({ name: 'terminal', repository: 'dossier' }), 'terminal · dossier');
});

test('the routes a surface calls that this window does not use are named, and no other', () => {
  // Mutations: name every route it calls; name the unlisted among them.
  const routes = [route('GET', '/v1/threads', 'read'), route('GET', '/v1/tools', UNREAD),
    route('POST', '/v1/threads/import', UNWRITTEN), route('POST', '/v1/tools/{}', 'unlisted')];
  assert.equal(leftOf({ routes }), 'GET /v1/tools; POST /v1/threads/import');
  assert.equal(leftOf({ routes: [routes[0]] }), '');
  assert.equal(leftOf(undefined), '');
});

test('a route left says each surface that calls it', () => {
  // Mutation: name the first surface alone.
  assert.equal(calledByShown(['terminal', 'prose']), 'called by terminal, prose');
  assert.equal(calledByShown([]), '');
});
