/**
 * How the Coverage panel words the harness's routes, what this window uses
 * of them, and what each other surface of the estate calls of them.
 *
 * Pure: it takes the documents `/harness/coverage` and `/harness/surfaces`
 * return and gives back what the panel shows, and imports nothing, so it is
 * asserted under node.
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

/** One route of the harness a surface calls, with what this window uses of it. */
export interface CalledRow {
  method: string;
  path: string;
  summary: string;
  kind: string;
  uses: UseRow[];
}

/** One other surface of the estate, and the harness's routes it calls. */
export interface SurfaceRow {
  name: string;
  repository: string;
  role: string;
  read_at: string;
  routes: CalledRow[];
  counts: Record<string, number>;
}

/** A route some surface calls and this window does not, with the surfaces that call it. */
export interface LeftRow {
  method: string;
  path: string;
  summary: string;
  kind: string;
  surfaces: string[];
}

/** `/harness/surfaces`. */
export interface SurfacesDocument {
  where: string;
  surfaces: SurfaceRow[];
  left: LeftRow[];
  counts: Record<string, number>;
  caveat: string;
}

/** How many other surfaces call the harness, and how many routes that leaves this window. */
export function surfacesShown(counts: Record<string, number> | undefined): string {
  const calling = `${count(counts, 'calling')} of ${count(counts, 'surfaces')} other surfaces call the harness`;
  const left = count(counts, 'left');
  if (left === 0) return `${calling}; this window uses every route they call`;
  return `${calling}; ${left} of the routes they call are not used by this window`;
}

/** What one surface calls of the harness, and how much of that this window uses. */
export function surfaceShown(counts: Record<string, number> | undefined): string {
  const calls = count(counts, 'calls');
  if (calls === 0) return 'calls none of the harness\'s routes';
  const left = count(counts, 'left');
  const unlisted = count(counts, 'unlisted');
  const parts = [`calls ${calls} of the harness's routes`, `this window uses ${count(counts, 'shown')} of them`];
  if (left > 0) parts.push(`${left} it does not`);
  if (unlisted > 0) parts.push(`${unlisted} this harness does not list`);
  return parts.join('; ');
}

/** A surface as the panel names it: what the estate calls it, and its repository. */
export function surfaceNamed(surface: Pick<SurfaceRow, 'name' | 'repository'>): string {
  return `${surface.name} · ${surface.repository}`;
}

/** The routes a surface calls that this window does not use, as the harness spells them. */
export function leftOf(surface: Pick<SurfaceRow, 'routes'> | undefined): string {
  return (surface?.routes ?? [])
    .filter((route) => route.kind === UNREAD || route.kind === UNWRITTEN)
    .map(routeShown)
    .join('; ');
}

/** Which surfaces call a route. */
export function calledByShown(surfaces: readonly string[] | undefined): string {
  const named = surfaces ?? [];
  return named.length === 0 ? '' : `called by ${named.join(', ')}`;
}
