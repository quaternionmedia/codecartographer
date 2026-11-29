/**
 * The window's journeys, who each is for, and what taking the window to a
 * stage does.
 *
 * The page is a model: a dock that records what was shown, and a canvas that
 * holds the last thing drawn. journeys.spec.ts sees the same in a browser.
 *
 *   npm run test:pure
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  AUDIENCES, DRAWS, JOURNEYS, NOTHING_KEPT, PLACES, byAudience, drawnShown, firstPlace, headShown, keptFrom,
  nextPlace, placeKey, placeNamed, previousPlace, putsOf, stageOfPanel, summaryShown, takeTo, windowsOf,
  wordsShown,
} from '../../dist-pure/layout/journeys.js';

/** Every window `panel_registry.ts` registers, read as the steps test reads it. */
const REGISTERED = [...readFileSync('src/layout/panel_registry.ts', 'utf8').matchAll(/^\s+id: '([a-z-]+)',/gm)]
  .map((match) => match[1]);

/** A page that draws whatever is asked unless `refuses` names it, and records the dock. */
function page({ drawn = null, refuses = {} } = {}) {
  const state = { drawn, asked: [], calls: [] };
  return {
    state,
    dock: {
      show(id, focus) { state.calls.push(['show', id, focus]); },
      maximise(id) { state.calls.push(['maximise', id]); },
      restore() { state.calls.push(['restore']); },
    },
    drawn: (subject) => state.drawn === subject,
    draw: async (subject) => {
      state.asked.push(subject);
      if (subject in refuses) return refuses[subject];
      state.drawn = subject;
      return null;
    },
  };
}

const place = (key) => {
  const found = placeNamed(key);
  assert.equal(placeKey(found), key, `no stage is named ${key}`);
  return found;
};

test('every window a stage names is registered, and a stage owns only what it brings forward', () => {
  assert.ok(REGISTERED.length > 0, 'no window ids found in panel_registry.ts; the pattern is stale');
  for (const { journey, stage } of PLACES) {
    const named = [...stage.forward, ...stage.owns];
    assert.deepEqual(named.filter((id) => !REGISTERED.includes(id)), [], `${journey.id}/${stage.id} names an unregistered window`);
    assert.deepEqual(stage.owns.filter((id) => !stage.forward.includes(id)), [], `${journey.id}/${stage.id} owns a window it does not bring forward`);
    assert.ok(stage.forward.length > 0, `${journey.id}/${stage.id} brings nothing forward`);
  }
});

test('within a journey each window is one stage\'s, so a window chosen names one stage', () => {
  for (const journey of JOURNEYS) {
    const owned = journey.stages.flatMap((stage) => stage.owns);
    assert.equal(new Set(owned).size, owned.length, `${journey.id} has a window two stages own`);
  }
});

test('every journey is for a group that is listed, every group has a journey, and each place has its own key', () => {
  const groups = AUDIENCES.map((audience) => audience.id);
  for (const journey of JOURNEYS) assert.ok(groups.includes(journey.audience), `${journey.id} is for no listed group`);
  for (const group of groups) assert.ok(JOURNEYS.some((journey) => journey.audience === group), `${group} has no journey`);
  const keys = PLACES.map(placeKey);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(PLACES.length, JOURNEYS.reduce((sum, journey) => sum + journey.stages.length, 0));
});

test('every put is a draw of something the window draws', () => {
  for (const found of PLACES) {
    for (const [verb, subject] of putsOf(found)) {
      assert.equal(verb, 'draw');
      assert.ok(DRAWS.includes(subject), `${placeKey(found)} draws ${subject}, which the window does not`);
      assert.notEqual(drawnShown(subject), subject, `${subject} has no words in the box`);
    }
  }
});

test('journeys are listed under who takes them, in the groups\' order, a group with none left out', () => {
  const listed = byAudience();
  assert.deepEqual(listed.map((entry) => entry.audience.id), AUDIENCES.map((audience) => audience.id));
  assert.deepEqual(listed.find((entry) => entry.audience.id === 'operator').journeys.map((j) => j.id), ['harness', 'design']);
  const one = byAudience(JOURNEYS.filter((journey) => journey.audience === 'steward'));
  assert.deepEqual(one.map((entry) => entry.audience.id), ['steward']);
});

test('a journey\'s windows are each stage\'s, once each', () => {
  const harness = JOURNEYS.find((journey) => journey.id === 'harness');
  assert.deepEqual(windowsOf(harness), ['harness-panel', 'graph', 'interactions-panel', 'threads-panel', 'coverage-panel']);
});

test('a stage\'s puts follow its journey\'s, and one both name is done once', () => {
  const journey = { id: 'j', name: 'J', audience: 'reader', stagedOn: [['draw', 'demo']], stages: [
    { id: 's', label: 'S', words: 'w', forward: ['graph'], owns: [], puts: [['draw', 'demo'], ['draw', 'coverage']] },
  ] };
  assert.deepEqual(putsOf(firstPlace(journey)), [['draw', 'demo'], ['draw', 'coverage']]);
});

test('next and back stay inside the journey', () => {
  const last = place('code/constructs');
  assert.equal(nextPlace(last), null);
  assert.equal(placeKey(previousPlace(last)), 'code/tune');
  const first = place('harness/reading');
  assert.equal(previousPlace(first), null);
  assert.equal(placeKey(nextPlace(first)), 'harness/calls');
});

test('a place no journey has is the first place', () => {
  assert.equal(placeKey(placeNamed('code/nowhere')), placeKey(PLACES[0]));
  assert.equal(placeKey(placeNamed(null)), placeKey(PLACES[0]));
});

test('a window chosen names the stage of this journey that owns it, and no other journey\'s', () => {
  const harness = JOURNEYS.find((journey) => journey.id === 'harness');
  assert.equal(placeKey(stageOfPanel(harness, 'threads-panel')), 'harness/conversations');
  assert.equal(stageOfPanel(harness, 'file-tree'), null);
  assert.equal(stageOfPanel(harness, 'graph'), null, 'the canvas is on every stage, so it names none');
});

test('going to a stage draws what it needs, then shows its windows, the one it is about last and focused', async () => {
  const at = page();
  const taken = await takeTo(place('harness/calls'), at);
  assert.deepEqual(at.state.asked, ['interactions']);
  assert.deepEqual(taken, { did: ['drew the harness\'s interactions'], needs: '' });
  assert.deepEqual(at.state.calls, [['restore'], ['show', 'graph', false], ['show', 'interactions-panel', true]]);
});

test('what is drawn already is not drawn again', async () => {
  const at = page({ drawn: 'demo' });
  const taken = await takeTo(place('code/tune'), at);
  assert.deepEqual(at.state.asked, []);
  assert.deepEqual(taken, { did: [], needs: '' });
});

test('a drawing of something else is replaced', async () => {
  const at = page({ drawn: 'coverage' });
  await takeTo(place('code/browse'), at);
  assert.deepEqual(at.state.asked, ['demo']);
});

test('a stage with no put draws nothing and leaves the canvas', async () => {
  const at = page({ drawn: 'coverage' });
  const taken = await takeTo(place('harness/conversations'), at);
  assert.deepEqual(at.state.asked, []);
  assert.equal(at.state.drawn, 'coverage');
  assert.deepEqual(taken, { did: [], needs: '' });
});

test('a draw refused is what the stage needs, in the window\'s sentence, and the windows come forward all the same', async () => {
  const at = page({ refuses: { coverage: 'the harness is not running' } });
  const taken = await takeTo(place('harness/routes'), at);
  assert.deepEqual(taken.did, []);
  assert.equal(taken.needs, 'the harness\'s routes against this window\'s could not be drawn: the harness is not running');
  assert.deepEqual(at.state.calls.at(-1), ['show', 'coverage-panel', true]);
});

test('on a reload nothing is drawn, and the stage says what draws it', async () => {
  const at = page();
  const taken = await takeTo(place('code/browse'), at, { reload: true });
  assert.deepEqual(at.state.asked, []);
  assert.equal(taken.needs, 'the demo is not drawn: ↻ draws it');
  assert.deepEqual(at.state.calls.at(-1), ['show', 'file-tree', true]);
});

test('on a reload a stage that needs nothing drawn needs nothing', async () => {
  const taken = await takeTo(place('harness/reading'), page(), { reload: true });
  assert.deepEqual(taken, { did: [], needs: '' });
});

test('what is kept is read field by field, and anything else is nothing kept', () => {
  assert.deepEqual(keptFrom(null), NOTHING_KEPT);
  assert.deepEqual(keptFrom('not json'), NOTHING_KEPT);
  assert.deepEqual(keptFrom('[1]'), NOTHING_KEPT);
  assert.equal(NOTHING_KEPT.open, false, 'a first visit opens no box');
  assert.deepEqual(
    keptFrom(JSON.stringify({ open: true, place: 'harness/calls', folded: true, x: 12, y: 40 })),
    { open: true, place: 'harness/calls', folded: true, x: 12, y: 40 },
  );
  assert.deepEqual(
    keptFrom(JSON.stringify({ open: 'yes', place: 'gone/away', folded: 1, x: '12', y: null })),
    { open: false, place: placeKey(PLACES[0]), folded: false, x: null, y: null },
  );
});

test('the box\'s head, a stage\'s sentence and the folded line', () => {
  assert.equal(headShown(place('harness/calls')), 'Watch the harness · 2. Calls');
  const { stage } = place('code/tune');
  assert.equal(wordsShown(stage), `G${stage.words.slice(1)}.`);
  assert.equal(summaryShown(null), '');
  assert.equal(summaryShown({ did: [], needs: '' }), '');
  assert.equal(summaryShown({ did: ['drew the demo'], needs: '' }), 'what the window did');
  assert.equal(summaryShown({ did: ['drew the demo'], needs: 'x' }), 'This stage needs something first');
});
