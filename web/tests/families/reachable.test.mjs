/**
 * The families are reachable here, as data rather than as an import.
 *
 * `records/DRAFT-a-family-is-bordered-by-what-it-drives.md` in the governance
 * corpus states which repositories are one working system. This host draws
 * maps, so it has to be able to reach that list and render it.
 *
 * NOT AN IMPORT. Pulling a governance tool into a front end to draw a picture
 * is the coupling `records/DRAFT-seams-on-standard-protocols.md` prevents. The
 * seam is a schema and a script: `ci/systems.py`, run in the clone beside this
 * one, or in the checkout `CODECARTO_CORPUS` names, and read as JSON.
 *
 * What it cannot say: whether anybody is working on a family. That is
 * `attention`, a different claim.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const CORPUS = process.env.CODECARTO_CORPUS || join(here, '..', '..', '..', '..', 'qm');
const absent = existsSync(join(CORPUS, 'ci', 'systems.py')) ? false
  : `no corpus with ci/systems.py at ${CORPUS}`;

/** The map, made once. The interpreter needs pyyaml; `PYTHON` names another. */
let made = null;
function map() {
  if (!made) {
    const done = spawnSync(process.env.PYTHON || 'python', ['ci/systems.py'], {
      cwd: CORPUS, encoding: 'utf8', maxBuffer: 1 << 26,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' },
    });
    assert.equal(done.status, 0, done.stderr || String(done.error));
    made = JSON.parse(done.stdout);
  }
  return made;
}

test('the map is shaped the way this host reads it', { skip: absent }, () => {
  const doc = map();
  // The schema `codecarto/services/show_service.py` reads.
  assert.equal(doc.schema, 'systems/1');
  const names = new Set(doc.families.map((f) => f.name));
  for (const f of doc.families) {
    assert.ok(f.name, 'a family has a name');
    assert.ok(f.drives, `${f.name} says what it drives`);
    assert.ok(f.within === null || names.has(f.within), `${f.name} is within a declared family`);
  }
  const ends = new Set([...doc.systems, ...doc.outside].map((s) => s.id));
  for (const link of doc.links) {
    assert.ok(ends.has(link.from) && ends.has(link.to), `${link.from} to ${link.to} has an end nobody lists`);
  }
});

test('this host is in the core family', { skip: absent }, () => {
  const families = new Map(map().systems.map((s) => [s.id, s.family]));
  assert.ok(families.get('codecartographer')?.includes('core'));
  assert.ok(families.get('dossier')?.includes('core'));
});

test('every family a repository claims is a declared one', { skip: absent }, () => {
  const names = new Set(map().families.map((f) => f.name));
  for (const s of map().systems) {
    for (const family of s.family) assert.ok(names.has(family), `${s.id} claims ${family}`);
  }
});
