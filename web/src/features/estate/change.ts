/**
 * What a pull request changes, joined to the repository drawn on the canvas.
 *
 * `/harness/change` reads a pull request from its host: what it is, where it
 * stands, and each file it changes with the symbols its patch names. A file
 * belongs to the node drawn for it, `file::<owner>/<repo>/<path>`; a file no
 * node is drawn for belongs to the nearest folder drawn above it, as a file
 * the pull request adds does on a drawing of the default branch; and a
 * symbol the patch names belongs to the node of that name the file contains.
 * A file with no node and no folder drawn is returned as not drawn, which is
 * what every file is while the canvas holds another repository.
 *
 * Pure: no DOM and no request, so `web/tests/pure/change.test.mjs` asserts
 * every branch under node.
 *
 * What it cannot do: mark a change inside a symbol the patch does not name,
 * or tell two symbols of one name in one file apart.
 */

/** One file of `/harness/change`'s `files`. */
export interface ChangedFile {
  path: string;
  /** GitHub's word: `added`, `modified`, `removed`, `renamed` and a few more. */
  status: string;
  additions: number;
  deletions: number;
  previous: string;
  /** The symbols the file's patch names. */
  symbols: string[];
}

/** `/harness/change`. */
export interface ChangeDocument {
  address: string;
  repository: string;
  url: string;
  number: number;
  title: string;
  summary: string;
  author: string;
  base: string;
  head: string;
  default_branch: string;
  against_default: boolean;
  state: { open: boolean; draft: boolean; merged: boolean; mergeable: string };
  opened: string;
  updated: string;
  commits: number;
  additions: number;
  deletions: number;
  changed: number;
  files: ChangedFile[];
  files_more: number;
  caveat: string;
  where: string;
}

/** What a mark is on: a file's own node, a folder holding files not drawn, or a symbol. */
export type MarkKind = 'file' | 'folder' | 'symbol';

export interface ChangeMark {
  kind: MarkKind;
  /** The file's status; `holds` for a folder; `named` for a symbol. */
  status: string;
  additions: number;
  deletions: number;
  /** The changed paths the mark stands for. */
  paths: string[];
  says: string;
}

/** As much of a drawn node as the join reads. */
export interface DrawnNode {
  id: string;
  label?: unknown;
}

/** As much of a drawn edge as the join reads. */
export interface DrawnEdge {
  source: unknown;
  target: unknown;
  kind?: unknown;
  metadata?: unknown;
}

export interface JoinedChange {
  /** Node id to the mark it carries. */
  byNode: Record<string, ChangeMark>;
  /** Changed paths with no node and no folder drawn. */
  undrawn: string[];
  counts: { files: number; folders: number; symbols: number };
}

export const NOTHING: JoinedChange = { byNode: {}, undrawn: [], counts: { files: 0, folders: 0, symbols: 0 } };

const PULL = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/pull\/\d+(?:[/?#].*)?$/;

/** Whether an address is a pull request this window can read the change of. */
export function isPull(address: unknown): address is string {
  return typeof address === 'string' && PULL.test(address.trim());
}

const some = (many: number, one: string, more: string): string => `${many} ${many === 1 ? one : more}`;

const endOf = (edge: DrawnEdge, end: 'source' | 'target'): string => {
  const found = edge[end];
  if (typeof found === 'string') return found;
  const id = (found as { id?: unknown } | null | undefined)?.id;
  return typeof id === 'string' ? id : '';
};

const kindOf = (edge: DrawnEdge): string => {
  if (typeof edge.kind === 'string') return edge.kind;
  const kind = (edge.metadata as { kind?: unknown } | null | undefined)?.kind;
  return typeof kind === 'string' ? kind : '';
};

/** A node to draw for a changed file the drawing holds no node for. */
export interface PlannedNode {
  id: string;
  /** The file's path from the folder it is drawn beside. */
  label: string;
  /** The nearest folder drawn above the file. */
  parent: string;
  path: string;
  status: string;
}

/** The id a changed file's node has, drawn or not. */
export function fileNode(repository: string, path: string): string {
  return `file::${repository}/${path}`;
}

/** The nearest folder drawn above a path, or '' when none is. */
function folderOf(repository: string, path: string, drawn: ReadonlyMap<string, unknown>): string {
  const root = `dir::${repository}`;
  const parts = path.split('/');
  for (let depth = parts.length - 1; depth >= 0; depth -= 1) {
    const folder = depth === 0 ? root : `${root}/${parts.slice(0, depth).join('/')}`;
    if (drawn.has(folder)) return folder;
  }
  return '';
}

/**
 * The nodes that would give each changed file a node of its own: one for
 * each file with a folder drawn above it and no node, at most `most`. A file
 * the pull request removes is planned too: it is in the base the canvas
 * draws, and the drawing leaves out the kinds of file its parser does not read.
 */
export function planNodes(
  change: Pick<ChangeDocument, 'repository' | 'files'> | null | undefined,
  nodes: readonly DrawnNode[],
  most: number,
): PlannedNode[] {
  if (!change || !change.repository || !Array.isArray(change.files)) return [];
  const drawn = new Map<string, DrawnNode>();
  for (const node of nodes) if (typeof node.id === 'string') drawn.set(node.id, node);
  const planned: PlannedNode[] = [];
  for (const file of change.files) {
    if (planned.length >= most) break;
    const id = fileNode(change.repository, file.path);
    if (drawn.has(id)) continue;
    const parent = folderOf(change.repository, file.path, drawn);
    if (!parent) continue;
    const under = parent.slice(`dir::${change.repository}`.length + 1);
    planned.push({
      id, parent, path: file.path, status: file.status,
      label: under ? file.path.slice(under.length + 1) : file.path,
    });
  }
  return planned;
}

/** One changed file in words: its path, its status, and the lines either way. */
export function fileShown(file: Pick<ChangedFile, 'path' | 'status' | 'additions' | 'deletions'>): string {
  return `${file.path} — ${file.status}, +${file.additions} −${file.deletions}`;
}

/**
 * Give each changed file to the node drawn for it or the nearest folder drawn
 * above it, and each symbol its patch names to the node of that name the
 * file's node contains.
 */
export function joinChange(
  change: Pick<ChangeDocument, 'repository' | 'files'> | null | undefined,
  nodes: readonly DrawnNode[],
  edges: readonly DrawnEdge[],
): JoinedChange {
  if (!change || !change.repository || !Array.isArray(change.files)) return NOTHING;
  const drawn = new Map<string, DrawnNode>();
  for (const node of nodes) if (typeof node.id === 'string') drawn.set(node.id, node);

  const within = new Map<string, string[]>();
  for (const edge of edges) {
    if (kindOf(edge) !== 'contains') continue;
    const from = endOf(edge, 'source');
    const to = endOf(edge, 'target');
    if (!from || !to) continue;
    const held = within.get(from);
    if (held) held.push(to);
    else within.set(from, [to]);
  }

  const byNode: Record<string, ChangeMark> = {};
  const undrawn: string[] = [];
  const counts = { files: 0, folders: 0, symbols: 0 };

  for (const file of change.files) {
    const own = fileNode(change.repository, file.path);
    if (drawn.has(own)) {
      byNode[own] = {
        kind: 'file', status: file.status, additions: file.additions, deletions: file.deletions,
        paths: [file.path], says: fileShown(file),
      };
      counts.files += 1;
      if (file.symbols.length === 0) continue;
      const wanted = new Set(file.symbols);
      // Every node the file contains, at any depth, by the name it is drawn under.
      const waiting = [...(within.get(own) ?? [])];
      const seen = new Set<string>();
      while (waiting.length > 0) {
        const id = waiting.pop() as string;
        if (seen.has(id)) continue;
        seen.add(id);
        const node = drawn.get(id);
        if (!node) continue;
        const label = typeof node.label === 'string' ? node.label : '';
        const name = [...wanted].find((symbol) => label === symbol || id.endsWith(`.${symbol}`));
        if (name && !byNode[id]) {
          byNode[id] = {
            kind: 'symbol', status: 'named', additions: 0, deletions: 0, paths: [file.path],
            says: `${name} — named by the change to ${file.path}`,
          };
          counts.symbols += 1;
        }
        waiting.push(...(within.get(id) ?? []));
      }
      continue;
    }
    const held = folderOf(change.repository, file.path, drawn);
    if (!held) {
      undrawn.push(file.path);
      continue;
    }
    const mark = byNode[held];
    if (mark && mark.kind === 'folder') {
      mark.additions += file.additions;
      mark.deletions += file.deletions;
      mark.paths.push(file.path);
      mark.says = `holds ${some(mark.paths.length, 'changed file', 'changed files')} this drawing has no node for: ${mark.paths.join(', ')}`;
    } else {
      byNode[held] = {
        kind: 'folder', status: 'holds', additions: file.additions, deletions: file.deletions,
        paths: [file.path],
        says: `holds 1 changed file this drawing has no node for: ${file.path}`,
      };
      counts.folders += 1;
    }
  }
  return { byNode, undrawn, counts };
}

/** What the change is, in one line: the lines either way and the files. */
export function changesShown(change: Pick<ChangeDocument, 'additions' | 'deletions' | 'changed'>): string {
  return `+${change.additions} −${change.deletions} in ${some(change.changed, 'file', 'files')}`;
}

/** GitHub's word for whether a pull request can be merged, as a reader meets it. */
const MERGEABLE: Record<string, string> = {
  clean: 'can be merged, with its checks passed',
  unstable: 'can be merged, with a check not passed',
  blocked: 'is blocked from merging',
  behind: 'is behind its base',
  dirty: 'conflicts with its base',
  draft: 'is a draft',
  has_hooks: 'can be merged, with hooks to run',
  unknown: 'has no merge state from GitHub yet',
};

/** Where the pull request stands, in one sentence. */
export function standingShown(change: Pick<ChangeDocument, 'state' | 'base' | 'head' | 'commits' | 'opened' | 'author'>): string {
  const state = change.state;
  const how = state.merged ? 'is merged'
    : !state.open ? 'is closed'
    : state.draft ? 'is a draft'
    : MERGEABLE[state.mergeable] ?? `has the merge state ${state.mergeable}`;
  const day = change.opened.slice(0, 10);
  return `${change.head} into ${change.base}, ${some(change.commits, 'commit', 'commits')}`
    + (change.author ? ` by ${change.author}` : '')
    + (day ? `, opened ${day}` : '')
    + `. It ${how}.`;
}

/** What the canvas shows of the change now, in one sentence. */
export function marksShown(joined: JoinedChange, change: Pick<ChangeDocument, 'files' | 'files_more'>): string {
  const listed = change.files.length;
  if (listed === 0) return 'the pull request changes no file';
  if (joined.undrawn.length === listed) {
    return 'none of its files is on the canvas: the drawing is of another repository, or is not finished';
  }
  const parts = [
    joined.counts.files ? `${some(joined.counts.files, 'file', 'files')} marked` : '',
    joined.counts.symbols ? `${some(joined.counts.symbols, 'symbol', 'symbols')} its patches name` : '',
    joined.counts.folders
      ? `${some(joined.counts.folders, 'folder', 'folders')} marked for files the drawing has no node for` : '',
    joined.undrawn.length ? `${some(joined.undrawn.length, 'file', 'files')} with nothing drawn to mark` : '',
  ].filter((part) => part !== '');
  return `on the canvas: ${parts.join(', ')}`
    + (change.files_more ? `. ${some(change.files_more, 'more file', 'more files')} changed and not read` : '');
}
