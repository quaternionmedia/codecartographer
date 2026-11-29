/**
 * Coverage Panel — the harness's routes, and which of them this window uses.
 *
 * Controls, not a canvas, and read-only. It shows what `/harness/coverage`
 * returned: each route the harness's own document lists, sorted into the
 * routes this window neither reads nor writes, the routes it uses with the
 * window route and panel for each, and the routes it uses that the harness
 * does not list.
 *
 * Under that it shows what `/harness/surfaces` returned: each other surface
 * of the estate, how many of the harness's routes it calls and how many of
 * those this window uses, and the routes a surface calls that this window
 * does not.
 *
 * Its controls draw either reading in the Graph panel, through the path
 * every other plot takes. A route this window does not use is a row that
 * stops at the route. The panel reads once when it opens and again when
 * asked: the harness's routes change when the harness is started again.
 */

import m from 'mithril';

import type { LayoutContext } from '../layout_context';
import { EstateService } from '../../features/estate/estate_service';
import { ProblemView } from '../../features/estate/problem_view';
import { Provenance } from '../../features/estate/provenance';
import type { EstateMetadata } from '../../features/estate/provenance';
import { isProblem } from '../../features/estate/seam_client';
import type { SeamProblem } from '../../features/estate/seam_client';
import { READING_ORDER } from '../../features/estate/interactions';
import {
  UNREAD, UNWRITTEN, calledByShown, holesShown, leftOf, ofKind, routeShown, serverShown, surfaceNamed,
  surfaceShown, surfacesShown, usedShown, usesShown,
} from '../../features/estate/coverage';
import type {
  CoverageDocument, LeftRow, RouteRow, SurfaceRow, SurfacesDocument,
} from '../../features/estate/coverage';
import '../../features/estate/estate.css';
import './coverage_panel.css';

function routeRow(route: RouteRow): m.Children {
  return m('div.estate__row.coverage__route', { 'data-route': routeShown(route), 'data-kind': route.kind }, [
    m('span.estate__dot'),
    m('span.estate__name', routeShown(route)),
    m('span.estate__actions', m('span.estate-view__rung', route.group)),
    route.summary ? m('p.estate__role', route.summary) : null,
    route.uses.length > 0 ? m('p.estate__where.coverage__uses', usesShown(route.uses)) : null,
  ]);
}

function section(name: string, heading: string, routes: RouteRow[], note?: string): m.Children {
  if (routes.length === 0) return null;
  return m('div.estate-view__section', { 'data-coverage': name }, [
    m('h4.estate-view__heading', heading),
    note ? m('p.estate-view__hint', note) : null,
    m('div.estate__rows', routes.map(routeRow)),
  ]);
}

function surfaceRow(surface: SurfaceRow): m.Children {
  return m('div.estate__row.coverage__surface', { 'data-surface': surface.name }, [
    m('span.estate__dot'),
    m('span.estate__name', surfaceNamed(surface)),
    m('span.estate__actions', m('span.estate-view__rung', surface.read_at)),
    m('p.estate__role', surface.role),
    m('p.estate__where.coverage__calls', surfaceShown(surface.counts)),
    leftOf(surface) ? m('p.estate__where.coverage__left', leftOf(surface)) : null,
  ]);
}

function leftRow(route: LeftRow): m.Children {
  return m('div.estate__row.coverage__route', { 'data-route': routeShown(route), 'data-kind': route.kind }, [
    m('span.estate__dot'),
    m('span.estate__name', routeShown(route)),
    route.summary ? m('p.estate__role', route.summary) : null,
    m('p.estate__where.coverage__called', calledByShown(route.surfaces)),
  ]);
}

export function createCoveragePanel(ctx: LayoutContext): m.Component {
  let found: CoverageDocument | null = null;
  let problem: SeamProblem | null = null;
  let surfaces: SurfacesDocument | null = null;
  let surfacesProblem: SeamProblem | null = null;
  /** Whether the graph on the canvas is in reading order, and not by a chosen algorithm. */
  let inReadingOrder = true;

  const harness = () => ctx.appState.api.harness;
  const metadata = () => ctx.appState.state.graphData?.metadata as EstateMetadata | undefined;

  const read = () => {
    void EstateService.coverage(harness()).then((outcome) => {
      if (isProblem(outcome)) {
        problem = outcome.problem;
        found = null;
      } else {
        problem = null;
        found = outcome.document as unknown as CoverageDocument;
      }
      m.redraw();
    });
    void EstateService.surfaces(harness()).then((outcome) => {
      if (isProblem(outcome)) {
        surfacesProblem = outcome.problem;
        surfaces = null;
      } else {
        surfacesProblem = null;
        surfaces = outcome.document as unknown as SurfacesDocument;
      }
      m.redraw();
    });
  };

  /**
   * Draw one reading. The first run is this panel's; a later run of the same
   * action is Graph Settings', by the algorithm chosen there.
   */
  const drawWith = (plot: (layout?: string) => Promise<boolean>) => () => {
    let first = true;
    inReadingOrder = true;
    void ctx.plotWith(() => {
      if (!first) inReadingOrder = false;
      first = false;
      return plot(inReadingOrder ? READING_ORDER : undefined);
    }).then((drew) => { if (drew) ctx.focusDockPanel('graph'); });
  };
  const draw = drawWith((layout) => ctx.actions.plot.drawCoverage(layout));
  const drawSurfaces = drawWith((layout) => ctx.actions.plot.drawSurfaces(layout));

  return {
    oninit: read,
    onremove: () => ctx.appState.update({ coverageProblem: null }),

    view: () => {
      const drawProblem = ctx.appState.state.coverageProblem;
      const held = metadata();
      const used = found ? found.routes.filter((route) => route.uses.length > 0) : [];

      return m('div.gl-panel.gl-panel--controls.gl-panel--coverage', [
        m('div.estate-view__section', { 'data-coverage': 'summary' }, [
          m('h4.estate-view__heading', 'The harness, and this window'),
          problem
            ? m(ProblemView, {
                problem, prefix: 'coverage',
                note: 'Nothing is listed. An empty list would look like a harness this window shows all of.',
                onRetry: read,
              })
            : null,
          found === null && !problem ? m('p.estate-view__pending', 'asking the harness…') : null,
          found
            ? [
                serverShown(found.title, found.version)
                  ? m('p.estate-view__hint.coverage__server', serverShown(found.title, found.version))
                  : null,
                m('p.estate-view__hint.coverage__used', usedShown(found.counts)),
                m('p.estate-view__hint.coverage__holes', holesShown(found.counts)),
                m('p.estate__where', [
                  m('button.coverage__link.coverage__draw', { type: 'button', onclick: draw }, 'draw served against shown'),
                  ' · ',
                  m('button.coverage__link.coverage__again', { type: 'button', onclick: read }, 'read again'),
                ]),
                m('p.estate-view__hint.coverage__hint',
                  'Read left to right: a group of routes, a route, this window\'s route that uses it, the panel. A row that stops at a route is one this window does not use.'),
                m('p.estate__where', m('a.coverage__link.coverage__where',
                  { href: found.where, target: '_blank', rel: 'noopener' }, found.where)),
              ]
            : null,
          drawProblem ? m(ProblemView, { problem: drawProblem, prefix: 'coverage-draw', onRetry: draw }) : null,
        ]),

        // Only when the canvas holds this seam's graph: its caveat, and where it was read.
        m(Provenance, { metadata: held, prefix: 'coverage-graph', kind: 'coverage' }),
        m(Provenance, { metadata: held, prefix: 'surfaces-graph', kind: 'surfaces' }),

        m('div.estate-view__section', { 'data-coverage': 'surfaces' }, [
          m('h4.estate-view__heading', 'The other surfaces, and this window'),
          surfacesProblem
            ? m(ProblemView, {
                problem: surfacesProblem, prefix: 'surfaces',
                note: 'No surface is listed. An empty list would look like an estate where nothing else calls the harness.',
                onRetry: read,
              })
            : null,
          surfaces === null && !surfacesProblem ? m('p.estate-view__pending', 'asking the harness…') : null,
          surfaces
            ? [
                m('p.estate-view__hint.coverage__calling', surfacesShown(surfaces.counts)),
                m('p.estate__where', m('button.coverage__link.coverage__draw-surfaces',
                  { type: 'button', onclick: drawSurfaces }, 'draw each surface against this window')),
                m('p.estate-view__hint.coverage__hint',
                  'Read left to right: a surface, a route of the harness it calls, this window\'s route that uses the same route, the panel. A row that stops at a route is one the surface calls and this window does not. What a surface calls is declared in this window\'s backend, read from its sources at the commit beside its name.'),
                m('div.estate__rows', surfaces.surfaces.map(surfaceRow)),
              ]
            : null,
        ]),
        surfaces && surfaces.left.length > 0
          ? m('div.estate-view__section', { 'data-coverage': 'left' }, [
              m('h4.estate-view__heading', 'Called by another surface and not by this window'),
              m('div.estate__rows', surfaces.left.map(leftRow)),
            ])
          : null,

        found
          ? [
              section('unwritten', 'Writes this window does not make', ofKind(found.routes, UNWRITTEN)),
              section('unread', 'Reads this window does not make', ofKind(found.routes, UNREAD)),
              section('unserved', 'Used here and not listed by this harness', found.unserved,
                'This window\'s backend names each of these; the harness that answered does not list it.'),
              section('used', 'Used by this window', used),
            ]
          : null,
      ]);
    },
  };
}
