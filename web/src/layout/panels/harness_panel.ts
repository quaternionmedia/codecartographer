/**
 * Harness Panel — what the harness is running and what it is asking.
 *
 * Controls, not a canvas: it lists the harness's tool runs, the questions it
 * holds for a person and its instructions, as `/harness/data` returned them,
 * and says under each list how many rows were held back.
 *
 * Two things here write, each relayed once by the window's API and each
 * offered only where that API says it is taken; elsewhere the panel says
 * where it is done instead.
 *
 * Under *Questions for a person* a person types the name answers are given
 * under and presses an option on a question's row, or types an answer where
 * the question lists none. The harness takes the first answer a question is
 * given; the panel prints its row or its refusal and reads the lists again.
 * One answer is out at a time, no control answers more than one question,
 * and no name is filled in. The name typed lasts as long as the page: the
 * panel stores nothing in the browser.
 *
 * Under *Instructions* a person types what should be done and presses once;
 * the harness records it and runs nothing, and the panel prints the
 * harness's row or its refusal and reads the lists again. No element here
 * acts on an instruction.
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
import { answerable, answeredShown, isHeld, nameNeeded, optionsOf } from '../../features/estate/answer';
import type { AnswerOutcome } from '../../features/estate/answer';
import { changesShown, fileShown, isPull, marksShown, standingShown } from '../../features/estate/change';
import type { ChangeDocument } from '../../features/estate/change';
import { EstateService } from '../../features/estate/estate_service';
import { recordedShown, sendable } from '../../features/estate/instruct';
import type { InstructOutcome, InstructStanding } from '../../features/estate/instruct';
import { READING_ORDER } from '../../features/estate/interactions';
import { ProblemView } from '../../features/estate/problem_view';
import { Provenance } from '../../features/estate/provenance';
import type { EstateMetadata } from '../../features/estate/provenance';
import { QUEUE, queueFollowDue, queueFollowShown, queueShown } from '../../features/estate/queue';
import type { QueueSummary } from '../../features/estate/queue';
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
  before: m.Children = null,
): m.Children {
  const more = heldBack(listing);
  return m('div.estate-view__section', { 'data-harness-list': name }, [
    m('h4.estate-view__heading', title),
    listing.problem
      ? m('p.estate-view__hint.harness__list-problem',
          [listing.problem, listing.remedy ? ` — ${listing.remedy}` : ''])
      : null,
    !listing.problem && listing.rows.length === 0 ? m('p.estate-view__hint', empty) : null,
    before,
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

/**
 * The name answers are given under, as typed. Held here so the panel closed
 * and opened again in the dock still has it; a page loaded again has none.
 */
let answeredBy = '';

/** Files of a change listed on a question's row, and symbols named beside each. */
const CHANGE_FILES = 12;
const CHANGE_SYMBOLS = 6;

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
  /** Whether an answer is taken here; null until the API has said. */
  let answerStanding: InstructStanding | null = null;
  let answering = false;
  /** What the last answer came to. Kept until the next press. */
  let given: AnswerOutcome | null = null;
  /** What is typed so far for each question that lists no options. */
  const drafts = new Map<string, string>();
  /** The queue counted, with the mark of the list; null until it is read. */
  let queue: QueueSummary | null = null;
  /** Whether a list that has changed draws the queue again. */
  let follow = true;
  /** Whether the queue on the canvas is in reading order, and not by a chosen algorithm. */
  let queueInReadingOrder = true;
  /** Whether a drawing of the queue is out. */
  let drawingQueue = false;
  /** When the queue was last drawn again for a list that had changed. */
  let followedAt: Date | null = null;

  const canvasMetadata = () =>
    ctx.appState.state.graphData?.metadata as (EstateMetadata & { mark?: unknown }) | undefined;

  /**
   * Draw the queue. The first run is this panel's; a later run of the same
   * action is Graph Settings', by the algorithm chosen there.
   */
  const runQueue = (keep: boolean): Promise<boolean> => {
    let first = true;
    drawingQueue = true;
    const done = (drew: boolean) => {
      drawingQueue = false;
      return drew;
    };
    return ctx.plotWith(() => {
      if (!first) queueInReadingOrder = false;
      const kept = first && keep;
      first = false;
      return ctx.actions.plot.drawQueue(queueInReadingOrder ? READING_ORDER : undefined, kept);
    }).then(done, () => done(false));
  };

  const drawQueue = () => {
    queueInReadingOrder = true;
    void runQueue(false).then((drew) => {
      if (drew) ctx.focusDockPanel('graph');
      m.redraw();
    });
  };

  /** Read the queue's counts and mark, and draw it again when it is followed and has changed. */
  const readQueue = () => {
    void EstateService.queue(ctx.appState.api.harness).then((found) => {
      queue = isProblem(found) ? null : found.document as unknown as QueueSummary;
      const held = canvasMetadata();
      if (queue && queueFollowDue(follow, held?.kind, held?.mark, queue.mark, drawingQueue)) {
        void runQueue(true).then((drew) => {
          if (drew) followedAt = new Date();
          m.redraw();
        });
      }
      m.redraw();
    });
  };

  const queueSection = (): m.Children => {
    const held = canvasMetadata();
    const drawn = held?.kind === QUEUE;
    const problem = ctx.appState.state.queueProblem;
    return m('div.estate-view__section', { 'data-harness-list': 'queue-drawing' }, [
      m('h4.estate-view__heading', 'The queue, drawn'),
      queue ? m('p.estate-view__hint.harness__queue-counts', queueShown(queue.counts)) : null,
      m('button.estate-view__draw.harness__queue-draw', { type: 'button', onclick: drawQueue }, 'draw the queue'),
      m('label.harness__queue-follow-label', [
        m('input.harness__queue-follow', {
          type: 'checkbox',
          checked: follow,
          onchange: (event: Event) => { follow = (event.target as HTMLInputElement).checked; },
        }),
        ' follow the harness',
      ]),
      drawn && follow && followedAt
        ? m('p.estate-view__hint.harness__queue-followed',
            `drawn again ${followedAt.toLocaleTimeString()}, for a list that had changed`)
        : null,
      m('p.estate-view__hint.harness__queue-hint',
        'Read left to right: the project a question is about, the question, what became of it. '
        + `${queueFollowShown(follow)} `
        + 'An algorithm chosen in Graph Settings draws it by that instead.'),
      problem ? m(ProblemView, { problem, prefix: 'harness-queue', onRetry: drawQueue }) : null,
      // Only when the canvas holds the queue's graph: its caveat, and the harness it was read from.
      m(Provenance, { metadata: held, prefix: 'queue-graph', kind: QUEUE }),
    ]);
  };

  /** What each question's pull request is and changes, once asked for, by question id. */
  const changes = new Map<string, ChangeDocument>();
  const changeProblems = new Map<string, SeamProblem>();
  /** The question whose pull request is being read now, or null. */
  let readingChange: string | null = null;

  /** Read a question's pull request from its host, and open what it changes on the canvas. */
  const openChange = (id: string, address: string) => {
    if (readingChange !== null) return;
    readingChange = id;
    void EstateService.change(ctx.appState.api.harness, address).then((found) => {
      readingChange = null;
      if (isProblem(found)) {
        changeProblems.set(id, found.problem);
        changes.delete(id);
      } else {
        const change = found.document as unknown as ChangeDocument;
        changeProblems.delete(id);
        changes.set(id, change);
        ctx.openChange(change);
      }
      m.redraw();
    });
  };

  /** What each option of a question starts: the option and the instruction's words. */
  const startsOf = (found: Record<string, unknown>): { option: string; text: string }[] =>
    (Array.isArray(found.starts) ? found.starts : [])
      .filter((start): start is { option: string; text: string } =>
        typeof start === 'object' && start !== null
        && typeof (start as { option?: unknown }).option === 'string'
        && typeof (start as { text?: unknown }).text === 'string');

  /** What a question says of itself, and what was read of the pull request it is about. */
  const substance = (found: Record<string, unknown>): m.Children => {
    const id = text(found.id);
    const address = text(found.address);
    const change = changes.get(id);
    const problem = changeProblems.get(id);
    const onCanvas = change !== undefined && ctx.changeShown() === change;
    return [
      found.summary ? m('p.estate__detail.harness__ask-summary', text(found.summary)) : null,
      found.changes ? m('p.estate__role.harness__ask-changes', text(found.changes)) : null,
      found.standing ? m('p.estate__role.harness__ask-standing', text(found.standing)) : null,
      found.last ? m('p.estate__detail.harness__ask-last', text(found.last)) : null,
      change
        ? m('div.harness__change', { 'data-change-of': id, 'data-on-canvas': onCanvas ? 'yes' : 'no' }, [
            !found.summary && change.summary
              ? m('p.estate__detail.harness__change-summary', change.summary) : null,
            m('p.estate__role.harness__change-size', changesShown(change)),
            m('p.estate__role.harness__change-standing', standingShown(change)),
            m('ul.harness__change-files', change.files.slice(0, CHANGE_FILES).map((file) =>
              m('li.harness__change-file', { 'data-path': file.path, 'data-status': file.status }, [
                fileShown(file),
                file.symbols.length ? ` — names ${file.symbols.slice(0, CHANGE_SYMBOLS).join(', ')}` : '',
              ]))),
            change.files.length > CHANGE_FILES || change.files_more > 0
              ? m('p.estate-view__hint.harness__change-more',
                  `${change.files.length - Math.min(change.files.length, CHANGE_FILES) + change.files_more} more files changed and not listed here`)
              : null,
            onCanvas
              ? m('p.estate-view__hint.harness__change-marks', marksShown(ctx.changeJoined(), change))
              : m('p.estate-view__hint.harness__change-marks', 'another change is on the canvas now'),
            m('p.estate-view__hint.harness__change-caveat', change.caveat),
          ])
        : null,
      problem
        ? m(ProblemView, {
            problem, prefix: 'harness-change',
            note: 'Nothing was read of the pull request, and the canvas is as it was.',
            onRetry: () => openChange(id, address),
          })
        : null,
      isPull(address)
        ? m('p.harness__ask-open', [
            m('button.harness__open-change', {
              type: 'button',
              disabled: readingChange !== null,
              onclick: () => openChange(id, address),
            }, readingChange === id ? 'reading the pull request…' : change ? 'draw what it changes again' : 'open what it changes'),
            ' ',
            m('a.harness__ask-address', { href: address, target: '_blank', rel: 'noopener' }, 'the pull request on its host'),
          ])
        : address
          ? m('p.harness__ask-open', m('a.harness__ask-address', { href: address, target: '_blank', rel: 'noopener' }, address))
          : null,
      found.options_mean ? m('p.estate-view__hint.harness__ask-means', text(found.options_mean)) : null,
      startsOf(found).length
        ? m('ul.harness__ask-starts', startsOf(found).map((start) =>
            m('li.harness__ask-start', { 'data-option': start.option }, [
              m('strong', start.option), ' starts: ', start.text,
            ])))
        : null,
    ];
  };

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

  const give = (id: string, response: string) => {
    if (!answerable(answeredBy, response, answering)) return;
    answering = true;
    given = null;
    void EstateService.answer(ctx.appState.api.harness, id, response, answeredBy).then((found) => {
      answering = false;
      given = found;
      if (found.kind === 'answered') drafts.delete(id);
      // A refusal is read against the list too: a question answered at another surface has left it.
      if (found.kind !== 'api-down') ask();
      m.redraw();
    });
  };

  const answerControls = (found: Record<string, unknown>): m.Children => {
    if (!answerStanding?.available || !isHeld(found)) return null;
    const id = text(found.id);
    const options = optionsOf(found);
    if (options.length) {
      return m('p.harness__answers', options.map((option) =>
        m('button.harness__answer', {
          type: 'button',
          'data-answer': option,
          disabled: !answerable(answeredBy, option, answering),
          onclick: () => give(id, option),
        }, option)));
    }
    const draft = drafts.get(id) ?? '';
    return m('form.harness__answers', {
      onsubmit: (event: Event) => {
        event.preventDefault();
        give(id, draft);
      },
    }, [
      m('input.harness__answer-text', {
        type: 'text',
        placeholder: 'the answer',
        'aria-label': `Answer to ${id}`,
        value: draft,
        oninput: (event: Event) => { drafts.set(id, (event.target as HTMLInputElement).value); },
      }),
      m('button.harness__answer', { type: 'submit', disabled: !answerable(answeredBy, draft, answering) }, 'answer'),
    ]);
  };

  const answerHead = (): m.Children => {
    if (answerStanding === null || !answerStanding.available) return null;
    return m('div.harness__answer-head', [
      m('label.harness__answer-by', [
        'Answers are given as ',
        m('input.harness__answer-name', {
          type: 'text',
          placeholder: 'a name',
          'aria-label': 'Name answers are given under',
          value: answeredBy,
          oninput: (event: Event) => { answeredBy = (event.target as HTMLInputElement).value; },
        }),
      ]),
      nameNeeded(answeredBy) ? m('p.estate-view__hint.harness__answer-needs', nameNeeded(answeredBy)) : null,
      given
        ? m('p.estate-view__hint.harness__answer-outcome', { 'data-kind': given.kind },
            given.kind === 'answered'
              ? answeredShown(given.response)
              : [given.problem, given.remedy ? ` — ${given.remedy}` : ''])
        : null,
    ]);
  };

  const answerFoot = (): m.Children => {
    if (answerStanding === null) return null;
    if (!answerStanding.available) {
      return m('p.estate-view__hint.harness__answer-away',
        [answerStanding.problem, answerStanding.remedy ? ` — ${answerStanding.remedy}` : '']);
    }
    return m('p.estate-view__hint.harness__answer-where', [
      'One press answers one question, and the harness takes the first answer a question is given. One is also answered in a terminal: ',
      m('code', 'qmcp human respond <id> <option>'),
      '.',
    ]);
  };

  const leave = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
    ctx.appState.update({ harnessReading: null, harnessProblem: null, queueProblem: null });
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
        // A drawing that finished since the last reading is marked now.
        if (ctx.changeShown()) ctx.applyChange();
        m.redraw();
      })
      .catch(() => undefined);
    readQueue();
  };

  return {
    oninit: () => {
      ask();
      readTools();
      void EstateService.instructStanding(ctx.appState.api.harness).then((found) => {
        standing = found;
        m.redraw();
      });
      void EstateService.answerStanding(ctx.appState.api.harness).then((found) => {
        answerStanding = found;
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
              queueSection(),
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
                  substance(found),
                  answerControls(found),
                ]), 'the harness holds no questions', answerFoot(), answerHead()),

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
