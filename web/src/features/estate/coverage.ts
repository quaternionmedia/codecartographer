/**
 * How the Coverage panel words the harness's routes and what this window uses of them.
 *
 * Pure: it takes the document `/harness/coverage` returns and gives back
 * what the panel shows, and imports nothing, so it is asserted under node.
 */

/** This window's route and panel that reads or writes one of the harness's. */
export interface UseRow {
  method: string;
  route: string;
  panel: string;
  label: string;
}

/** One route of the harness, with what this window uses of it. */
export interface RouteRow {
  method: string;
  path: string;
  summary: string;
  group: string;
  kind: string;
  uses: UseRow[];
}

/** `/harness/coverage`. */
export interface CoverageDocument {
  where: string;
  title: unknown;
  version: unknown;
  routes: RouteRow[];
  unserved: RouteRow[];
  counts: Record<string, number>;
  caveat: string;
}

/** The kinds of a route this window does not use. */
export const UNREAD = 'unread';
export const UNWRITTEN = 'unwritten';

const count = (counts: Record<string, number> | undefined, kind: string): number => {
  const held = counts?.[kind];
  return typeof held === 'number' && Number.isFinite(held) ? held : 0;
};

/** The routes of one kind, in the order the document lists them. */
export function ofKind(routes: readonly RouteRow[] | undefined, kind: string): RouteRow[] {
  return (routes ?? []).filter((route) => route.kind === kind);
}

/** A route as the harness spells it. */
export function routeShown(route: Pick<RouteRow, 'method' | 'path'>): string {
  return `${route.method} ${route.path}`;
}

/** How many routes the harness serves and how many this window uses. */
export function usedShown(counts: Record<string, number> | undefined): string {
  const used = count(counts, 'read') + count(counts, 'written');
  return `the harness lists ${count(counts, 'served')} routes; this window reads ${count(counts, 'read')} and writes ${count(counts, 'written')} of them, ${used} in all`;
}

/** How many routes this window does not use, or that there are none. */
export function holesShown(counts: Record<string, number> | undefined): string {
  const unread = count(counts, UNREAD);
  const unwritten = count(counts, UNWRITTEN);
  if (unread + unwritten === 0) return 'this window reads or writes every route the harness lists';
  return `not used by this window: ${unread} it could read and ${unwritten} it could write`;
}

/** Which of this window's routes and panels use a route. */
export function usesShown(uses: readonly UseRow[] | undefined): string {
  return (uses ?? []).map((use) => `${use.method} ${use.route} · ${use.label}`).join('; ');
}

/** What the harness says it is, or nothing when it does not say. */
export function serverShown(title: unknown, version: unknown): string {
  const name = typeof title === 'string' ? title.trim() : '';
  const which = typeof version === 'string' ? version.trim() : '';
  if (!name) return '';
  return which ? `${name} ${which}` : name;
}
