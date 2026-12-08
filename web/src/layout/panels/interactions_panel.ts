/**
 * Interactions Panel — who did what at the harness, and through which way in.
 *
 * Controls, not a canvas, and read-only. It shows what `/harness/machines`
 * returned, when the orchestrator's log names a machine: each machine with
 * where its newest line leaves it, and the lines newest first. That is read
 * from a file and is shown whether or not the harness answers. Under it, it
 * shows what `/harness/interactions` returned: which harness answered, a table of names by act and way in, a
 * lane per act and way in counted over time, and the interactions newest
 * first. A row that names nobody says so; no element here answers a question
 * or starts anything at the harness.
 *
 * Its button draws the same rows as a graph in the Graph panel, through the
 * path every other plot takes: as rows alone, set close, unless its checkbox
 * asks for every source, project, chat and session as a node.
 *
 * The reading is asked again on an interval while the panel is in the page,
 * and cleared when the panel leaves. While *follow the harness* is ticked and
 * the canvas holds the graph this panel drew, a reading that lists other rows,
 * or other lines for a machine, draws the graph again, as it was asked for, with the old one kept until the
 * new one arrives; the Graph panel is not brought forward for it. Unticked,
 * the graph stays as drawn and the panel says when the harness has moved on.
 */

import m from 'mithril';

import type { LayoutContext } from '../layout_context';
import { ProblemView } from '../../features/estate/problem_view';
import { Provenance } from '../../features/estate/provenance';
import type { EstateMetadata } from '../../features/estate/provenance';
import { heldBack, whenShown } from '../../features/estate/run_state';
import {
  READING_ORDER, actShown, answersShown, cellLevel, detailAsked, edgeKey, followDue, followShown, instanceShown,
  machinesMark, moreNamesShown, mostInACell, readingMark, staleShown, standsClass, standsShown, undatedShown,
  whoShown,
} from '../../features/estate/interactions';
import type {
  Interaction, KeyLine, KeyedEdge, Lane, Machine, MachineLine, MachinesDocument, WhoRow,
} from '../../features/estate/interactions';
import '../../features/estate/estate.css';
import './interactions_panel.css';

/** How often the harness is read while the panel is open. */
export const POLL_MS = 5000;

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

/** A name, and beside it the field of the harness's row it was read from. */
function named(who: string | null, from: string | null): m.Children {
  return [whoShown(who), from ? [' — ', m('code', from)] : null];
}

function whoRow(found: WhoRow): m.Children {
  return m('div.estate__row.interactions__who', {
    'data-who': found.who ?? '',
    'data-named': found.who ? 'yes' : 'no',
    'data-act': found.act,
    'data-way': found.way ?? '',
  }, [
    m('span.estate__dot'),
    m('span.estate__name', named(found.who, found.who_from)),
    m('span.estate__actions', m('span.estate-view__rung.interactions__count', String(found.count))),
    m('p.estate__role', actShown(found.act, found.way)),
    found.last ? m('p.estate__where', `newest ${whenShown(found.last)}`) : null,
  ]);
}

function laneRow(lane: Lane, most: number): m.Children {
  return m('div.interactions__lane', { 'data-act': lane.act, 'data-way': lane.way ?? '' }, [
    m('span.interactions__lane-name', actShown(lane.act, lane.way)),
    m('span.interactions__cells', { role: 'img', 'aria-label': `${actShown(lane.act, lane.way)}: ${lane.count}` },
      lane.cells.map((count) =>
        m('span.interactions__cell', { 'data-level': String(cellLevel(count, most)), 'data-count': String(count) }))),
    m('span.interactions__lane-count', String(lane.count)),
  ]);
}

function interactionRow(found: Interaction): m.Children {
  const through = [
    found.session ? `session ${text(found.session)}` : '',
    found.chat ? `chat ${text(found.chat)}` : '',
    found.turn ? `turn ${text(found.turn)}` : '',
  ].filter((part) => part !== '');
  return m('div.estate__row.interactions__row', {
    'data-act': found.act,
    'data-way': found.way ?? '',
    'data-ref': text(found.ref),
    'data-named': found.who ? 'yes' : 'no',
  }, [
    m('span.estate__dot'),
    m('span.estate__name', text(found.what)),
    m('span.estate__actions', m('span.estate-view__rung', actShown(found.act, found.way))),
    m('p.estate__detail.interactions__by', named(found.who, found.who_from)),
    m('p.estate__role', [
      m('code', text(found.ref)),
      found.project ? ` — ${found.project}` : '',
    ]),
    through.length ? m('p.estate__role.interactions__through', through.join(' · ')) : null,
    m('p.estate__where', found.at ? whenShown(found.at) : 'no time recorded'),
  ]);
}

function machineRow(found: Machine, own: boolean): m.Children {
  return m('div.estate__row.interactions__machine', {
    class: standsClass(found.stands),
    'data-machine': found.name,
    'data-stands': found.stands ?? '',
    'data-own': own ? 'yes' : 'no',
  }, [
    m('span.estate__dot'),
    m('span.estate__name', found.name),
    m('span.estate__actions', m('span.estate-view__rung', standsShown(found.stands))),
    own ? m('p.estate__detail', 'the harness this window reads') : null,
    m('p.estate__role', [
      found.since ? `since ${whenShown(found.since)}` : 'no line says here or away',
      found.port_here ? ` · port ${found.port_here} here` : '',
    ]),
  ]);
}

function machineLine(found: MachineLine): m.Children {
  return m('div.estate__row.interactions__line', { 'data-kind': found.kind, 'data-machine': found.machine }, [
    m('span.estate__dot'),
    m('span.estate__name', found.machine),
    m('span.estate__actions', m('span.estate-view__rung', found.kind)),
    m('p.estate__where', [
      found.at ? whenShown(found.at) : 'no time recorded',
      found.by ? [' — ', m('code', found.by)] : null,
    ]),
  ]);
}

/** The machines the orchestrator's log names, or nothing when it names none. */
function machinesShown(reading: MachinesDocument | null): m.Children {
  if (!reading || reading.machines.length === 0) return null;
  return m('div.estate-view__section', { 'data-interactions': 'machines' }, [
    m('h4.estate-view__heading', 'Machines'),
    m('div.estate__rows', reading.machines.map((found) => machineRow(found, found.name === reading.this))),
    m('div.estate__rows', reading.lines.rows.map(machineLine)),
    reading.lines.more > 0
      ? m('p.estate-view__hint.interactions__more-lines', `${reading.lines.more} older lines the log holds`)
      : null,
    m('p.estate-view__hint.interactions__machines-caveat', [reading.caveat, ' — ', m('code', reading.log.where)]),
  ]);
}

/**
 * The key to the drawn graph's edges: a line in each colour an edge is drawn
 * in, with the kinds drawn in it, and the dash of a row that names nobody.
 * The colours are the graph's own; none is chosen here.
 */
function keyShown(key: { lines: KeyLine[]; dashed: boolean }): m.Children {
  const sample = (stroke: string, dash?: string) =>
    m('svg.interactions__key-line', { width: 26, height: 8, 'aria-hidden': 'true' },
      m('line', { x1: 0, y1: 4, x2: 26, y2: 4, stroke, 'stroke-width': 3, 'stroke-dasharray': dash }));
  return m('p.interactions__key', [
    key.lines.map((line) =>
      m('span.interactions__key-entry', { 'data-kinds': line.kinds.join(',') },
        [sample(line.color), line.kinds.join(', ')])),
    key.dashed
      ? m('span.interactions__key-entry.interactions__key-dashed', [sample('currentColor', '6,4'), 'names nobody'])
      : null,
  ]);
}

export function createInteractionsPanel(ctx: LayoutContext): m.Component {
  let timer: ReturnType<typeof setInterval> | null = null;
  let root: Element | null = null;
  /** When the reading on screen arrived, by this window's clock. */
  let readAt: Date | null = null;
  /** Whether the next drawing has every source, project, chat and session as a node. */
  let everyNode = false;
  /** Whether a reading that lists other rows draws the graph again. */
  let follow = true;
  /** The detail the graph on the canvas was asked for with. */
  let drawnDetail = detailAsked(false);
  /** Whether the graph on the canvas is in reading order, and not by a chosen algorithm. */
  let inReadingOrder = false;
  /** The mark of the reading the graph on the canvas was drawn beside, once this panel drew one. */
  let drawnMark: string | null = null;
  /** Whether a drawing is out. */
  let drawing = false;
  /** When the graph was last drawn again for the harness's rows, by this window's clock. */
  let followedAt: Date | null = null;

  /** The rows the harness lists and the lines the log holds for each machine. */
  const markNow = (): string | null => {
    const reading = ctx.appState.state.interactionsReading;
    return reading ? `${readingMark(reading)}\n\n${machinesMark(ctx.appState.state.machinesReading)}` : null;
  };

  /**
   * Draw the graph as it was last asked for. The first run is this panel's;
   * a later run of the same action is Graph Settings', by the algorithm
   * chosen there, and the graph is then no longer in reading order.
   */
  const run = (keep: boolean): Promise<boolean> => {
    let first = true;
    const detail = drawnDetail;
    drawing = true;
    return ctx.plotWith(() => {
      if (!first) inReadingOrder = false;
      const request = inReadingOrder ? { layout: READING_ORDER, detail } : { detail };
      const kept = first && keep;
      first = false;
      return ctx.actions.plot.drawInteractions(request, kept);
    }).then((drew) => {
      drawing = false;
      if (drew) drawnMark = markNow();
      return drew;
    }, () => {
      drawing = false;
      return false;
    });
  };

  const leave = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
    ctx.appState.update({ interactionsReading: null, interactionsProblem: null, machinesReading: null });
  };

  const ask = () => {
    // A panel closed in the dock is taken out of the page without this
    // component being told, so the interval checks for itself.
    if (root && !root.isConnected) {
      leave();
      return;
    }
    void ctx.actions.plot
      .loadHarnessMachines()
      .catch(() => undefined)
      .then(() => ctx.actions.plot.loadHarnessInteractions())
      .then(() => {
        const state = ctx.appState.state;
        const reading = state.interactionsReading;
        if (reading) readAt = new Date();
        const kind = (state.graphData?.metadata as EstateMetadata | undefined)?.kind;
        if (reading && followDue(follow, kind, drawnMark, markNow() ?? '', drawing)) {
          void run(true).then((drew) => {
            if (drew) followedAt = new Date();
            m.redraw();
          });
        }
        m.redraw();
      })
      .catch(() => undefined);
  };

  const draw = () => {
    // In reading order on the press. A layout chosen in Graph Settings
    // afterwards runs the action again, and is asked for as chosen.
    drawnDetail = detailAsked(everyNode);
    inReadingOrder = true;
    void run(false).then((drew) => { if (drew) ctx.focusDockPanel('graph'); });
  };

  return {
    oninit: ask,
    oncreate: (vnode) => {
      root = vnode.dom;
      timer = setInterval(ask, POLL_MS);
    },
    onremove: leave,

    view: () => {
      const state = ctx.appState.state;
      const reading = state.interactionsReading;
      const problem = state.interactionsProblem;
      const most = reading ? mostInACell(reading.over_time.lanes) : 0;
      const metadata = state.graphData?.metadata as EstateMetadata | undefined;
      // The key and the staleness are of this seam's graph, while it is drawn.
      const drawn = metadata?.kind === 'interactions' ? state.graphData : null;
      const key = drawn ? edgeKey((drawn.graph?.edges ?? []) as KeyedEdge[]) : null;
      const stale = drawn && reading && !follow
        ? staleShown(metadata?.rows, reading.interactions.shown + reading.interactions.more)
        : '';

      return m('div.gl-panel.gl-panel--controls.gl-panel--interactions', [
        problem
          ? m(ProblemView, {
              problem,
              prefix: 'interactions',
              note: 'Nothing is listed. An empty list would look like a harness nobody used.',
              onRetry: () => {
                ctx.appState.update({ interactionsProblem: null });
                ask();
              },
            })
          : null,

        reading === null && !problem
          ? m('p.estate-view__pending', 'asking the harness…')
          : null,

        machinesShown(state.machinesReading),

        reading
          ? m('div.estate-view__section', { 'data-interactions': 'graph' }, [
              m('button.estate-view__draw.interactions__draw', { onclick: draw }, 'draw as a graph'),
              m('label.interactions__every', [
                m('input.interactions__every-node', {
                  type: 'checkbox',
                  checked: everyNode,
                  onchange: (event: Event) => { everyNode = (event.target as HTMLInputElement).checked; },
                }),
                ' with sources, projects and sessions as nodes',
              ]),
              m('label.interactions__every', [
                m('input.interactions__follow', {
                  type: 'checkbox',
                  checked: follow,
                  onchange: (event: Event) => { follow = (event.target as HTMLInputElement).checked; },
                }),
                ' follow the harness',
              ]),
              drawn && follow && followedAt
                ? m('p.estate-view__hint.interactions__followed',
                    `drawn again ${followedAt.toLocaleTimeString()}, for rows or lines it had not been drawn with`)
                : null,
              key ? keyShown(key) : null,
              stale ? m('p.estate-view__hint.interactions__stale', stale) : null,
              m('p.estate-view__hint.interactions__draw-hint',
                'Read left to right: who, the instruction with the way it came in, the question it raised, who answered; '
                + 'rows that do not fit one column continue in the next block to the right. '
                + `${followShown(follow)} `
                + 'An algorithm chosen in Graph Settings draws it by that instead.'),
            ])
          : null,

        // Only when the canvas holds this seam's graph: its caveat, and the
        // harness it was read from.
        m(Provenance, { metadata, prefix: 'interactions-graph', kind: 'interactions' }),

        reading
          ? [
              m('p.estate-view__hint.interactions__read',
                `read ${readAt ? readAt.toLocaleTimeString() : 'just now'}, and again every ${POLL_MS / 1000} s while this panel is open`),

              m('div.estate-view__section', { 'data-interactions': 'instance' }, [
                m('h4.estate-view__heading', 'Which harness'),
                m('div.estate__rows',
                  m('div.estate__row.interactions__instance', {
                    class: reading.instance.identified ? 'is-live' : 'is-down',
                    'data-identified': reading.instance.identified ? 'yes' : 'no',
                  }, [
                    m('span.estate__dot'),
                    m('span.estate__name', m('code', reading.instance.where)),
                    reading.instance.identified
                      ? m('p.estate__detail', instanceShown(reading.instance, whenShown))
                      : m('p.estate__problem', [
                          reading.instance.problem,
                          reading.instance.remedy ? ` — ${reading.instance.remedy}` : '',
                        ]),
                  ])),
              ]),

              m('div.estate-view__section', { 'data-interactions': 'who' }, [
                m('h4.estate-view__heading', 'Who, and which way in'),
                reading.who.rows.length === 0
                  ? m('p.estate-view__hint', 'the harness holds no instruction, question, answer or tool run')
                  : null,
                m('div.estate__rows', reading.who.rows.map(whoRow)),
                moreNamesShown(reading.who.more)
                  ? m('p.estate-view__hint.interactions__more-names', moreNamesShown(reading.who.more))
                  : null,
              ]),

              m('div.estate-view__section', { 'data-interactions': 'over-time' }, [
                m('h4.estate-view__heading', 'Over time'),
                reading.over_time.lanes.length
                  ? [
                      m('div.interactions__lanes', reading.over_time.lanes.map((lane) => laneRow(lane, most))),
                      m('p.estate-view__hint.interactions__span',
                        `from ${whenShown(reading.over_time.from)} to ${whenShown(reading.over_time.to)}, in ${reading.over_time.cells} equal spans`),
                    ]
                  : m('p.estate-view__hint', 'no interaction read carries a time'),
                undatedShown(reading.over_time.undated)
                  ? m('p.estate-view__hint.interactions__undated', undatedShown(reading.over_time.undated))
                  : null,
              ]),

              m('div.estate-view__section', { 'data-interactions': 'rows' }, [
                m('h4.estate-view__heading', 'Newest first'),
                m('div.estate__rows', reading.interactions.rows.map(interactionRow)),
                heldBack(reading.interactions)
                  ? m('p.estate-view__hint.interactions__more', heldBack(reading.interactions))
                  : null,
                answersShown(reading.answers)
                  ? m('p.estate-view__hint.interactions__answers', answersShown(reading.answers))
                  : null,
                reading.unread_lists.map((found) =>
                  m('p.estate-view__hint.interactions__unread-list',
                    [`${found.what} not read: ${found.problem}`, found.remedy ? ` — ${found.remedy}` : ''])),
              ]),

              m('p.estate-view__hint.interactions__caveat', reading.caveat),
            ]
          : null,
      ]);
    },
  };
}
