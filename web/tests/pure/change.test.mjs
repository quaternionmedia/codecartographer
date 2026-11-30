/**
 * What a pull request changes, joined to the repository drawn on the canvas.
 *
 *   npm run test:pure
 *
 * Each test names the mutation it was seen to fail under.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  NOTHING, changesShown, fileShown, isPull, joinChange, marksShown, planNodes, standingShown,
} from '../../dist-pure/features/estate/change.js';

const REPO = 'org/alpha';
const file = (path, status = 'modified', symbols = [], additions = 2, deletions = 1) =>
  ({ path, status, additions, deletions, previous: '', symbols });
const change = (...files) => ({ repository: REPO, files, files_more: 0 });

const DRAWN = [
  { id: 'dir::org/alpha' },
  { id: 'dir::org/alpha/src' },
  { id: 'dir::org/alpha/.github/workflows' },
  { id: 'file::org/alpha/src/gate.py', label: 'gate.py' },
  { id: 'file::org/alpha/src/other.py', label: 'other.py' },
  { id: 'gate.Gate', label: 'Gate' },
  { id: 'gate.Gate.listed', label: 'listed' },
  { id: 'gate.request_for', label: 'request_for' },
  { id: 'other.request_for', label: 'request_for' },
];
const EDGES = [
  { source: 'dir::org/alpha/src', target: 'file::org/alpha/src/gate.py', kind: 'contains' },
  { source: 'file::org/alpha/src/gate.py', target: 'gate.Gate', kind: 'contains' },
  { source: { id: 'gate.Gate' }, target: { id: 'gate.Gate.listed' }, metadata: { kind: 'contains' } },
  { source: 'file::org/alpha/src/gate.py', target: 'gate.request_for', kind: 'contains' },
  { source: 'file::org/alpha/src/other.py', target: 'other.request_for', kind: 'contains' },
  { source: 'gate.request_for', target: 'other.request_for', kind: 'depends_on' },
];

test('an address is a pull request on github and nothing else', () => {
  // Mutation: take any address that holds `/pull/` -- a look-alike host is offered a control.
  assert.equal(isPull('https://github.com/org/alpha/pull/7'), true);
  assert.equal(isPull(' https://github.com/org/alpha/pull/7/files '), true);
  for (const other of ['https://github.com.evil.example/org/alpha/pull/7', 'https://github.com/org/alpha/issues/7',
    'https://github.com/org/alpha/pull/x', 'http://github.com/org/alpha/pull/7', '', null, 7]) {
    assert.equal(isPull(other), false, String(other));
  }
});

test('a changed file is marked on the node drawn for it, with its status and its lines', () => {
  // Mutations: mark the folder when the file is drawn -- the file is not
  // marked; leave the status off -- a removed file reads as a modified one.
  const joined = joinChange(change(file('src/gate.py', 'removed', [], 0, 9)), DRAWN, EDGES);
  assert.deepEqual(joined.byNode['file::org/alpha/src/gate.py'], {
    kind: 'file', status: 'removed', additions: 0, deletions: 9, paths: ['src/gate.py'],
    says: 'src/gate.py — removed, +0 −9',
  });
  assert.deepEqual(joined.counts, { files: 1, folders: 0, symbols: 0 });
  assert.deepEqual(joined.undrawn, []);
  assert.equal(joined.byNode['dir::org/alpha/src'], undefined);
});

test('a file with no node is marked on the nearest folder drawn above it, and the folder counts them', () => {
  // Mutations: mark the root for every file not drawn -- `workflows` is not
  // marked; keep the first file alone -- the folder holds one; sum nothing.
  const joined = joinChange(
    change(file('.github/workflows/black.yml', 'modified', [], 10, 1), file('.github/workflows/ruff.yml', 'modified', [], 9, 1),
      file('notes/deep/new.txt', 'added', [], 3, 0)),
    DRAWN, EDGES,
  );
  const folder = joined.byNode['dir::org/alpha/.github/workflows'];
  assert.equal(folder.kind, 'folder');
  assert.deepEqual(folder.paths, ['.github/workflows/black.yml', '.github/workflows/ruff.yml']);
  assert.deepEqual([folder.additions, folder.deletions], [19, 2]);
  assert.match(folder.says, /^holds 2 changed files this drawing has no node for: /);
  assert.equal(joined.byNode['dir::org/alpha'].says, 'holds 1 changed file this drawing has no node for: notes/deep/new.txt');
  assert.deepEqual(joined.counts, { files: 0, folders: 2, symbols: 0 });
});

test('a symbol the patch names is marked where the file contains it, at any depth, and nowhere else', () => {
  // Mutations: mark every node of that name -- `other.request_for` is
  // marked; follow every edge -- the same; look one step down -- `listed`,
  // inside the class, is not marked; mark every symbol of a changed file.
  const joined = joinChange(change(file('src/gate.py', 'modified', ['request_for', 'listed', 'gone'])), DRAWN, EDGES);
  assert.equal(joined.byNode['gate.request_for'].kind, 'symbol');
  assert.equal(joined.byNode['gate.request_for'].says, 'request_for — named by the change to src/gate.py');
  assert.equal(joined.byNode['gate.Gate.listed'].kind, 'symbol');
  assert.equal(joined.byNode['gate.Gate'], undefined);
  assert.equal(joined.byNode['other.request_for'], undefined);
  assert.deepEqual(joined.counts, { files: 1, folders: 0, symbols: 2 });
});

test('with another repository on the canvas nothing is marked and every file is said as not drawn', () => {
  // Mutation: mark by the path alone -- a file of the same path in another repository is marked.
  const joined = joinChange({ repository: 'org/beta', files: [file('src/gate.py')], files_more: 0 }, DRAWN, EDGES);
  assert.deepEqual(joined.byNode, {});
  assert.deepEqual(joined.undrawn, ['src/gate.py']);
  assert.equal(marksShown(joined, { files: [file('src/gate.py')], files_more: 0 }),
    'none of its files is on the canvas: the drawing is of another repository, or is not finished');
});

test('no change, or a change with no files, marks nothing', () => {
  // Mutation: join a missing change -- the join throws on a canvas with no change opened.
  assert.equal(joinChange(null, DRAWN, EDGES), NOTHING);
  assert.equal(joinChange({ repository: '', files: [] }, DRAWN, EDGES), NOTHING);
  assert.deepEqual(joinChange(change(), DRAWN, EDGES).byNode, {});
  assert.equal(marksShown(NOTHING, { files: [], files_more: 0 }), 'the pull request changes no file');
});

test('a node is planned for each changed file with a folder drawn and no node, beside that folder', () => {
  // Mutations: plan a node for a file already drawn -- two nodes share an
  // id; name it by its whole path under a folder that already says where it
  // is; plan past the most asked for; plan one with nothing drawn above it.
  const planned = planNodes(
    change(file('src/gate.py'), file('.github/workflows/black.yml'), file('notes/deep/new.txt', 'added'), file('old.db', 'removed')),
    DRAWN, 10,
  );
  assert.deepEqual(planned, [
    { id: 'file::org/alpha/.github/workflows/black.yml', label: 'black.yml', parent: 'dir::org/alpha/.github/workflows',
      path: '.github/workflows/black.yml', status: 'modified' },
    { id: 'file::org/alpha/notes/deep/new.txt', label: 'notes/deep/new.txt', parent: 'dir::org/alpha',
      path: 'notes/deep/new.txt', status: 'added' },
    { id: 'file::org/alpha/old.db', label: 'old.db', parent: 'dir::org/alpha', path: 'old.db', status: 'removed' },
  ]);
  assert.equal(planNodes(change(file('a.yml'), file('b.yml'), file('c.yml')), DRAWN, 2).length, 2);
  assert.deepEqual(planNodes({ repository: 'org/beta', files: [file('a.yml')] }, DRAWN, 10), []);
  assert.deepEqual(planNodes(null, DRAWN, 10), []);
});

test('once a planned node is drawn its file is marked on it and its folder is not', () => {
  // Mutation: go on marking the folder for a file that now has a node.
  const files = change(file('.github/workflows/black.yml'));
  const drawn = [...DRAWN, ...planNodes(files, DRAWN, 10).map((plan) => ({ id: plan.id, label: plan.label }))];
  const joined = joinChange(files, drawn, EDGES);
  assert.equal(joined.byNode['file::org/alpha/.github/workflows/black.yml'].kind, 'file');
  assert.equal(joined.byNode['dir::org/alpha/.github/workflows'], undefined);
});

test('what the change is and where it stands are each one sentence', () => {
  // Mutations: say `1 files`; say a draft can be merged; leave the author
  // off; say GitHub's word for a state this window has a sentence for.
  assert.equal(changesShown({ additions: 29, deletions: 3, changed: 3 }), '+29 −3 in 3 files');
  assert.equal(changesShown({ additions: 1, deletions: 0, changed: 1 }), '+1 −0 in 1 file');
  assert.equal(fileShown(file('a.py', 'added', [], 4, 0)), 'a.py — added, +4 −0');
  const base = { base: 'main', head: 'fix/x', commits: 1, opened: '2026-11-01T15:23:32Z', author: 'pat',
    state: { open: true, draft: false, merged: false, mergeable: 'clean' } };
  assert.equal(standingShown(base),
    'fix/x into main, 1 commit by pat, opened 2026-11-01. It can be merged, with its checks passed.');
  assert.match(standingShown({ ...base, commits: 2, author: '', state: { ...base.state, draft: true } }),
    /^fix\/x into main, 2 commits, opened 2026-11-01\. It is a draft\.$/);
  assert.match(standingShown({ ...base, state: { ...base.state, mergeable: 'dirty' } }), /It conflicts with its base\.$/);
  assert.match(standingShown({ ...base, state: { ...base.state, open: false, merged: true } }), /It is merged\.$/);
  assert.match(standingShown({ ...base, state: { ...base.state, open: false } }), /It is closed\.$/);
  assert.match(standingShown({ ...base, state: { ...base.state, mergeable: 'novel' } }), /It has the merge state novel\.$/);
});

test('what the canvas shows of a change says each kind of mark and what was not read', () => {
  // Mutations: say nothing of the folders; say nothing of the files not
  // read; say a part no mark was made of.
  const files = [file('src/gate.py', 'modified', ['request_for']), file('.github/workflows/black.yml')];
  const joined = joinChange({ repository: REPO, files }, DRAWN, EDGES);
  assert.equal(marksShown(joined, { files, files_more: 4 }),
    'on the canvas: 1 file marked, 1 symbol its patches name, 1 folder marked for files the drawing has no node for. '
    + '4 more files changed and not read');
  const one = joinChange(change(file('src/gate.py')), DRAWN, EDGES);
  assert.equal(marksShown(one, { files: [file('src/gate.py')], files_more: 0 }), 'on the canvas: 1 file marked');
});
