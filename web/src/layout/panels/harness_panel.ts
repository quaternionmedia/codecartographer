/**
 * Harness Panel — what the harness is running and what it is asking.
 *
 * Controls, not a canvas: it lists the harness's tool runs, the questions it
 * holds for a person and its instructions, as `/harness/data` returned them,
 * and says under each list how many rows were held back.
 *
 * One element writes. Under *Instructions* a person types what should be
 * done and presses once; the window's API relays it to the harness, which
 * records it and runs nothing, and the panel prints the harness's row or its
 * refusal and reads the lists again. The form is offered only where the API
 * says an instruction is taken, and otherwise the panel says where one is
 * given. No element here answers a question or acts on an instruction.
 *
 * Under *Tool runs* are the tools the harness offers, as `/harness/tools`
 * returned them: each with what it says it does and what it takes. They are
 * read when the panel opens and on *read the tools again*. No element here
 * runs a tool.
 *
 * The run states it lists are drawn on the canvas by `RunStateExtension`. A
 * state whose project no drawn box names is listed here with that said, so a
 * reader sees every state the harness gave whether or not a box shows it.
 *
 * The reading is asked again on an interval while the panel is in the page.
 * When the panel leaves, the reading is cleared and the boxes lose their
 * marks: a state nobody is refreshing is not shown.
 */

import m from 'mithril';

import type { LayoutContext } from '../layout_context';
import { EstateService } from '../../features/estate/estate_service';
import { recordedShown, sendable } from '../../features/estate/instruct';
import type { InstructOutcome, InstructStanding } from '../../features/estate/instruct';
import { ProblemView } from '../../features/estate/problem_view';
import { heldBack, joinStates, unplacedShown, whenShown } from '../../features/estate/run_state';
import type { HarnessListing, RunState } from '../../features/estate/run_state';
import { isProblem } from '../../features/estate/seam_client';
import type { SeamProblem } from '../../features/estate/seam_client';
import { TAKES_NOTHING, takesShown, toolsMoreShown, toolsShown } from '../../features/estate/tools';
import type { ToolRow, ToolsDocument } from '../../features/estate/tools';
import '../../features/estate/estate.css';
import './harness_panel.css';

/** How often the harness is read while the panel is open. */
export const POLL_MS = 5000;

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

function listed(
  title: string,
  name: string,
  listing: HarnessListing,
  row: (found: Record<string, unknown>) => m.Children,
  empty: string,
  after: m.Children = null,
): m.Children {
  const more = heldBack(listing);
  return m('div.estate-view__section', { 'data-harness-list': name }, [
    m('h4.estate-view__heading', title),
    listing.problem
      ? m('p.estate-view__hint.harness__list-problem',
          [listing.problem, listing.remedy ? ` — ${listing.remedy}` : ''])
      : null,
    !listing.problem && listing.rows.length === 0 ? m('p.estate-view__hint', empty) : null,
    m('div.estate__rows', listing.rows.map(row)),
    more ? m('p.estate-view__hint.harness__more', more) : null,
    after,
  ]);
}

function toolRow(tool: ToolRow): m.Children {
  return m('div.estate__row.harness__tool', { 'data-tool': tool.name }, [
    m('span.estate__dot'),
    m('span.estate__name', tool.name),
    m('p.estate__detail.harness__tool-says', [tool.says, tool.cut ? m('span.harness__cut', ' (cut short)') : null]),
    tool.takes.length === 0
      ? m('p.estate__role.harness__takes-nothing', TAKES_NOTHING)
      : tool.takes.map((takes) => m('p.estate__role.harness__takes', { 'data-takes': takes.name }, takesShown(takes))),
  ]);
}

export function createHarnessPanel(ctx: LayoutContext): m.Component {
  let timer: ReturnType<typeof setInterval> | null = null;
  let root: Element | null = null;
  /** When the reading on screen arrived, by this window's clock. */
  let readAt: Date | null = null;
  /** Whether an instruction is taken here; null until the API has said. */
  let standing: InstructStanding | null = null;
  let typed = '';
  let project = '';
  let sending = false;
  /** What the last press came to. Kept until the next press. */
  let outcome: InstructOutcome | null = null;
  let tools: ToolsDocument | null = null;
  let toolsProblem: SeamProblem | null = null;

  const readTools = () => {
    void EstateService.tools(ctx.appState.api.harness).then((found) => {
      if (isProblem(found)) {
        toolsProblem = found.problem;
        tools = null;
      } else {
        toolsProblem = null;
        tools = found.document as unknown as ToolsDocument;
      }
      m.redraw();
    });
  };

  const toolsSection = (): m.Children =>
    tools || toolsProblem
      ? m('div.estate-view__section', { 'data-harness-list': 'tools' }, [
          m('h4.estate-view__heading', 'Tools the harness offers'),
          toolsProblem
            ? m(ProblemView, {
                problem: toolsProblem, prefix: 'harness-tools',
                note: 'No tool is listed. An empty list would read as a harness that offers none.',
                onRetry: readTools,
              })
            : null,
          tools
            ? [
                m('p.estate-view__hint.harness__tools', toolsShown(tools.count)),
                m('div.estate__rows', tools.tools.map(toolRow)),
                toolsMoreShown(tools.more) ? m('p.estate-view__hint.harness__tools-more', toolsMoreShown(tools.more)) : null,
                m('p.estate-view__hint.harness__tools-what', [
                  'A tool listed is one the harness would take a call for, whether or not what it reaches is answering. Nothing in this panel runs one. ',
                  m('button.harness__tools-again', { type: 'button', onclick: readTools }, 'read the tools again'),
                ]),
                m('p.estate__where', m('a.harness__tools-where', { href: tools.where, target: '_blank', rel: 'noopener' }, tools.where)),
              ]
            : null,
        ])
      : null;

  const send = (event: Event) => {
    event.preventDefault();
    if (!sendable(typed, sending)) return;
    sending = true;
    outcome = null;
    void EstateService.instruct(ctx.appState.api.harness, typed, project).then((found) => {
      sending = false;
      outcome = found;
      if (found.kind === 'recorded') {
        typed = '';
        project = '';
        ask();
      }
      m.redraw();
    });
  };

  const instructForm = (): m.Children => {
    if (standing === null) return null;
    if (!standing.available) {
      return m('p.estate-view__hint.harness__instruct-away',
        [standing.problem, standing.remedy ? ` — ${standing.remedy}` : '']);
    }
    return m('form.harness__instruct', { onsubmit: send }, [
      m('textarea.harness__instruct-text', {
        rows: 2,
        placeholder: 'what should be done',
        'aria-label': 'Instruction',
        value: typed,
        oninput: (event: Event) => { typed = (event.target as HTMLTextAreaElement).value; },
      }),
      m('div.harness__instruct-row', [
        m('input.harness__instruct-project', {
          type: 'text',
          placeholder: 'project (read from the text when blank)',
          'aria-label': 'Project',
          value: project,
          oninput: (event: Event) => { project = (event.target as HTMLInputElement).value; },
        }),
        m('button.harness__instruct-send', { type: 'submit', disabled: !sendable(typed, sending) },
          sending ? 'recording…' : 'record instruction'),
      ]),
      outcome
        ? m('p.estate-view__hint.harness__instruct-outcome', { 'data-kind': outcome.kind },
            outcome.kind === 'recorded'
              ? recordedShown(outcome.instruction)
              : [outcome.problem, outcome.remedy ? ` — ${outcome.remedy}` : ''])
        : null,
      m('p.estate-view__hint.harness__instruct-what', [
        'The harness records it and runs nothing. Acting on one starts in a terminal: ',
        m('code', 'qmcp instructions act <id> --runtime <name>'),
        '.',
      ]),
    ]);
  };

  const leave = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
    ctx.appState.update({ harnessReading: null, harnessProblem: null });
    ctx.applyRunState();
  };

  const ask = () => {
    // A panel closed in the dock is taken out of the page without this
    // component being told, so the interval checks for itself.
    if (root && !root.isConnected) {
      leave();
      return;
    }
    void ctx.actions.plot
      .loadHarnessReading()
      .then(() => {
        if (ctx.appState.state.harnessReading) readAt = new Date();
        ctx.applyRunState();
        m.redraw();
      })
      .catch(() => undefined);
  };

  return {
    oninit: () => {
      ask();
      readTools();
      void EstateService.instructStanding(ctx.appState.api.harness).then((found) => {
        standing = found;
        m.redraw();
      });
    },
    oncreate: (vnode) => {
      root = vnode.dom;
      timer = setInterval(ask, POLL_MS);
    },
    onremove: leave,

    view: () => {
      const state = ctx.appState.state;
      const reading = state.harnessReading;
      const problem = state.harnessProblem;
      const joined = reading ? joinStates(reading.states, ctx.canvasNodes()) : null;
      const unmatched = new Set((joined?.unmatched ?? []).map((s: RunState) => s.project));

      return m('div.gl-panel.gl-panel--controls.gl-panel--harness', [
        problem
          ? m(ProblemView, {
              problem,
              prefix: 'harness',
              note: 'Nothing is listed. An empty list would look like an idle harness.',
              onRetry: () => {
                ctx.appState.update({ harnessProblem: null });
                ask();
              },
            })
          : null,

        reading === null && !problem
          ? m('p.estate-view__pending', 'asking the harness…')
          : null,

        reading
          ? [
              m('p.estate-view__hint.harness__read',
                `read ${readAt ? readAt.toLocaleTimeString() : 'just now'}, and again every ${POLL_MS / 1000} s while this panel is open`),
              m('div.estate-view__section', { 'data-harness-list': 'states' }, [
                m('h4.estate-view__heading', 'On the canvas'),
                reading.states.length === 0
                  ? m('p.estate-view__hint', 'no instruction acted on and no question waiting names a project')
                  : null,
                m('div.estate__rows', reading.states.map((found) =>
                  m('div.estate__row.harness__state', {
                    'data-project': found.project,
                    'data-run-state': found.state,
                    'data-on-canvas': unmatched.has(found.project) ? 'no' : 'yes',
                  }, [
                    m('span.estate__dot'),
                    m('span.estate__name', found.project),
                    m('span.estate__actions', m('span.estate-view__rung', found.state)),
                    m('p.estate__detail', found.because),
                    unmatched.has(found.project)
                      ? m('p.estate__where.harness__unmatched', 'no box drawn names this project')
                      : null,
                  ]))),
                reading.unplaced.map((found) =>
                  m('p.estate-view__hint.harness__unplaced', unplacedShown(found))),
                m('p.estate-view__hint', reading.caveat),
              ]),

              listed('Questions for a person', 'queue', reading.queue, (found) =>
                m('div.estate__row', { 'data-ask': text(found.id), class: found.status === 'pending' ? 'is-live' : '' }, [
                  m('span.estate__dot'),
                  m('span.estate__name', text(found.prompt)),
                  m('span.estate__actions', m('span.estate-view__rung', text(found.status))),
                  m('p.estate__role', [
                    m('code', text(found.id)),
                    found.project ? ` — ${text(found.project)}` : '',
                  ]),
                  Array.isArray(found.options) && found.options.length
                    ? m('p.estate__detail', `options: ${found.options.map(text).join(', ')}`)
                    : null,
                  found.expires_at ? m('p.estate__where', `expires ${whenShown(found.expires_at)}`) : null,
                ]), 'the harness holds no questions',
                m('p.estate-view__hint.harness__answer-where', [
                  'Answered in a terminal: ',
                  m('code', 'qmcp human respond <id> <option>'),
                  '. Nothing in this panel answers.',
                ])),

              listed('Instructions', 'instructions', reading.instructions, (found) =>
                m('div.estate__row', { 'data-instruction': text(found.id) }, [
                  m('span.estate__dot'),
                  m('span.estate__name', text(found.text)),
                  m('span.estate__actions', m('span.estate-view__rung', text(found.status))),
                  m('p.estate__role', [
                    m('code', text(found.id)),
                    found.project ? ` — ${text(found.project)}` : ' — no project resolved',
                  ]),
                  found.outcome_text ? m('p.estate__detail', text(found.outcome_text)) : null,
                  m('p.estate__where', `updated ${whenShown(found.updated_at)}`),
                ]), 'the harness holds no instructions', instructForm()),

              listed('Tool runs', 'runs', reading.runs, (found) =>
                m('div.estate__row', { 'data-run': text(found.id) }, [
                  m('span.estate__dot'),
                  m('span.estate__name', text(found.tool_name)),
                  m('span.estate__actions', m('span.estate-view__rung', text(found.status))),
                  found.error ? m('p.estate__detail', text(found.error)) : null,
                  m('p.estate__where', whenShown(found.created_at)),
                ]), 'the harness recorded no tool runs'),
            ]
          : null,

        toolsSection(),
      ]);
    },
  };
}
