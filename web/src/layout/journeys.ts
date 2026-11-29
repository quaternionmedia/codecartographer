/**
 * The window's journeys: the paths a person takes through its windows, a
 * stage at a time, and who each path is for.
 *
 * A journey is for one group of people (`AUDIENCES`): someone reading code,
 * someone running the harness, someone keeping the organisation. It is two
 * groupings. Its windows: each stage brings a few forward, the one it is
 * about first, and owns the ones that say a person is on it. Its state: each
 * stage's `puts`, what the window does to stand where the stage is, after the
 * journey's own `stagedOn`. A put is a verb the window already has and its
 * subject, done only where it is not so already.
 *
 * The Tour box (`components/tour_box.ts`) is the one place a journey is
 * chosen and stepped. Going to a stage takes the window there (`takeTo`);
 * choosing a window another stage of the journey owns moves the box to that
 * stage and takes the window nowhere (`stageOfPanel`).
 *
 * The shape is apothecary's tour (`apothecary/journeys.py` and
 * `apothecary/static/widgets/tour_popover.js` there): journeys in an order,
 * stages with `forward`, `owns` and `puts`, a box over the page kept by the
 * browser. Three things differ. The journeys are grouped by who takes them,
 * where apothecary's follow one chain. A put here only draws a reading, since
 * every other state a stage could need is a panel's own. And a stage carries
 * no word of whether it works: nothing here is kept on a server.
 *
 * Every put is a read. No stage sends an instruction, saves a design, or
 * starts anything at the harness; those are a person's, at the panel the
 * stage brings forward.
 *
 * No Golden Layout or Mithril import, so this compiles under
 * `tsconfig.pure.json` and is asserted under `node --test`.
 */

import type { StepDock } from './steps';

export type AudienceId = 'reader' | 'operator' | 'steward';

export interface Audience {
  readonly id: AudienceId;
  /** Its heading among the box's journeys. */
  readonly title: string;
  /** What a person of the group comes to the window for. */
  readonly comes: string;
}

/** The groups of people, in the order the box lists them. */
export const AUDIENCES: readonly Audience[] = [
  { id: 'reader', title: 'Reading code', comes: 'to read a codebase as a graph' },
  { id: 'operator', title: 'Running the harness', comes: 'to see what the harness is doing, and has done' },
  { id: 'steward', title: 'Keeping the organisation', comes: 'to read the estate the corpus and dossier describe' },
];

/** What a put does. `draw`: a reading drawn on the canvas, where it is not the one drawn. */
export type PutVerb = 'draw';
export type Put = readonly [PutVerb, string];

/** What `draw` takes: each a graph the window draws from a read. */
export const DRAWS = [
  'demo', 'interactions', 'coverage', 'surfaces', 'designer', 'capabilities', 'overview', 'topology',
] as const;

export interface Stage {
  readonly id: string;
  /** Its name in the box, after its number. */
  readonly label: string;
  /** The box's words for it: what is in view, and what there is to do. */
  readonly words: string;
  /**
   * The windows entering it brings forward, the one it is about first: that
   * one is in front where two share a stack. A closed one is opened again.
   */
  readonly forward: readonly string[];
  /** The windows that say a person is on it, when chosen. Each is one stage's within its journey. */
  readonly owns: readonly string[];
  /** What the window does to stand here, after the journey's `stagedOn`. */
  readonly puts: readonly Put[];
}

export interface Journey {
  readonly id: string;
  /** What a person does and to what: a verb and one thing. */
  readonly name: string;
  readonly audience: AudienceId;
  /** What the window does for every stage of it, before the stage's own puts. */
  readonly stagedOn: readonly Put[];
  readonly stages: readonly Stage[];
}

export const JOURNEYS: readonly Journey[] = [
  {
    id: 'code',
    name: 'Read a codebase',
    audience: 'reader',
    stagedOn: [],
    stages: [
      {
        id: 'open',
        label: 'Open',
        words: 'the Open window, where a repository, a path or an example is chosen, and ▶ Plot draws it',
        forward: ['open', 'graph'],
        owns: ['open'],
        puts: [],
      },
      {
        id: 'browse',
        label: 'Browse',
        words: 'the Files window over the demo drawn: a folder opens, a file is drawn alone',
        forward: ['file-tree', 'graph'],
        owns: ['file-tree'],
        puts: [['draw', 'demo']],
      },
      {
        id: 'tune',
        label: 'Tune',
        words: 'Graph Settings: the renderer, the layout and the look of what is drawn',
        forward: ['graph-settings-panel', 'graph'],
        owns: ['graph-settings-panel'],
        puts: [['draw', 'demo']],
      },
      {
        id: 'constructs',
        label: 'Constructs',
        words: 'the Chrestomathy window beside the canvas: what is drawn, read as the constructs it is',
        forward: ['chrestomathy-panel', 'graph'],
        owns: ['chrestomathy-panel'],
        puts: [['draw', 'demo']],
      },
    ],
  },
  {
    id: 'harness',
    name: 'Watch the harness',
    audience: 'operator',
    stagedOn: [],
    stages: [
      {
        id: 'reading',
        label: 'Reading',
        words: 'the Harness window: its runs, its queue, what is held for a person, and the tools it offers',
        forward: ['harness-panel', 'graph'],
        owns: ['harness-panel'],
        puts: [],
      },
      {
        id: 'calls',
        label: 'Calls',
        words: 'the Interactions window, and who did what at the harness drawn on the canvas',
        forward: ['interactions-panel', 'graph'],
        owns: ['interactions-panel'],
        puts: [['draw', 'interactions']],
      },
      {
        id: 'conversations',
        label: 'Conversations',
        words: 'the Threads window: a conversation chosen there is drawn turn by turn, with what it settled under it',
        forward: ['threads-panel', 'graph'],
        owns: ['threads-panel'],
        puts: [],
      },
      {
        id: 'routes',
        label: 'Routes',
        words: 'the Coverage window, and each route of the harness against the ones this window reads, drawn',
        forward: ['coverage-panel', 'graph'],
        owns: ['coverage-panel'],
        puts: [['draw', 'coverage']],
      },
    ],
  },
  {
    id: 'design',
    name: 'Compose a design',
    audience: 'operator',
    stagedOn: [],
    stages: [
      {
        id: 'shapes',
        label: 'Shapes',
        words: 'the Designer window, and every shape the harness declares against what it needs, drawn',
        forward: ['designer-panel', 'graph'],
        owns: ['designer-panel'],
        puts: [['draw', 'designer']],
      },
      {
        id: 'draft',
        label: 'Draft',
        words: 'the Compose window, where a design is drafted from those shapes; saving it is a press there',
        forward: ['compose-panel', 'graph'],
        owns: ['compose-panel'],
        puts: [],
      },
    ],
  },
  {
    id: 'estate',
    name: 'Read the estate',
    audience: 'steward',
    stagedOn: [],
    stages: [
      {
        id: 'seams',
        label: 'Seams',
        words: 'the Estate window: each seam this window reads, and whether it answers',
        forward: ['estate-panel', 'graph'],
        owns: ['estate-panel'],
        puts: [],
      },
      {
        id: 'topology',
        label: 'Topology',
        words: 'the Topology window, and the estate as the harness measures it, drawn',
        forward: ['topology-panel', 'graph'],
        owns: ['topology-panel'],
        puts: [['draw', 'topology']],
      },
      {
        id: 'capabilities',
        label: 'Capabilities',
        words: 'the Capabilities window, and what the registry declares, drawn',
        forward: ['capabilities-panel', 'graph'],
        owns: ['capabilities-panel'],
        puts: [['draw', 'capabilities']],
      },
      {
        id: 'overview',
        label: 'Overview',
        words: 'the Overview window, and dossier\'s reading of the organisation, drawn',
        forward: ['overview-panel', 'graph'],
        owns: ['overview-panel'],
        puts: [['draw', 'overview']],
      },
    ],
  },
];

/** A stage's place: its journey, and its number in it from 0. */
export interface Place {
  readonly journey: Journey;
  readonly stage: Stage;
  readonly at: number;
}

/** Every stage in the journeys' order. */
export const PLACES: readonly Place[] = JOURNEYS.flatMap((journey) =>
  journey.stages.map((stage, at) => ({ journey, stage, at })));

/** Its key where a place is kept: `journey/stage`. */
export function placeKey(place: Place): string {
  return `${place.journey.id}/${place.stage.id}`;
}

/** The place `key` names, or the first place where it names none. */
export function placeNamed(key: string | null | undefined): Place {
  return PLACES.find((place) => placeKey(place) === key) ?? PLACES[0];
}

/** The stage after `place` in its journey, or null after its last. */
export function nextPlace(place: Place): Place | null {
  const stage = place.journey.stages[place.at + 1];
  return stage ? { journey: place.journey, stage, at: place.at + 1 } : null;
}

/** The stage before `place` in its journey, or null before its first. */
export function previousPlace(place: Place): Place | null {
  const stage = place.journey.stages[place.at - 1];
  return stage ? { journey: place.journey, stage, at: place.at - 1 } : null;
}

/** A journey's first stage. */
export function firstPlace(journey: Journey): Place {
  return { journey, stage: journey.stages[0], at: 0 };
}

export interface AudienceJourneys {
  readonly audience: Audience;
  readonly journeys: readonly Journey[];
}

/** The journeys under who takes them, in the audiences' order; a group with none is left out. */
export function byAudience(journeys: readonly Journey[] = JOURNEYS): AudienceJourneys[] {
  return AUDIENCES
    .map((audience) => ({ audience, journeys: journeys.filter((journey) => journey.audience === audience.id) }))
    .filter((entry) => entry.journeys.length > 0);
}

/** Every window a journey brings forward at some stage, each once, in stage order. */
export function windowsOf(journey: Journey): string[] {
  return [...new Set(journey.stages.flatMap((stage) => stage.forward))];
}

/** Everything the window does for a stage: the journey's puts, then the stage's, each once. */
export function putsOf(place: Place): Put[] {
  const seen = new Set<string>();
  return [...place.journey.stagedOn, ...place.stage.puts].filter(([verb, subject]) => {
    const key = `${verb}:${subject}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The stage of `journey` that owns window `panelId`, or null where none
 * does. A window another journey owns is no stage of this one.
 */
export function stageOfPanel(journey: Journey, panelId: string): Place | null {
  const at = journey.stages.findIndex((stage) => stage.owns.includes(panelId));
  return at < 0 ? null : { journey, stage: journey.stages[at], at };
}

/** As much of the window as taking it to a stage asks of it. */
export interface TourPage {
  readonly dock: StepDock;
  /** Whether the canvas holds what `draw subject` drew. */
  drawn(subject: string): boolean;
  /** Draw `subject` on the canvas. Null when it drew, else why it did not, in a sentence. */
  draw(subject: string): Promise<string | null>;
}

/** What taking the window to a stage came to. */
export interface Taken {
  /** What the window did on the way, each a line. */
  readonly did: readonly string[];
  /** What the stage needs that the window could not bring, or empty. */
  readonly needs: string;
}

const DRAWN: Readonly<Record<string, string>> = {
  demo: 'the demo',
  interactions: 'the harness\'s interactions',
  coverage: 'the harness\'s routes against this window\'s',
  surfaces: 'what each surface calls of the harness',
  designer: 'the shapes the harness declares',
  capabilities: 'the registry\'s declarations',
  overview: 'dossier\'s reading',
  topology: 'the topology',
};

/** A draw's subject as a line of the box names it. */
export function drawnShown(subject: string): string {
  return DRAWN[subject] ?? subject;
}

/**
 * Take `page` to `place`: its puts done, each only where it is not so
 * already, then its windows brought forward.
 *
 * With `reload`, nobody pressed anything -- a page opened with the box left
 * open -- and nothing is drawn: the line says ↻ draws it.
 *
 * A put that fails leaves the rest and names what the stage needs; the
 * windows come forward all the same, so a person stands where it is done.
 * Whatever was maximised is restored first, and the window the stage is about
 * is shown last and alone takes the focus, as `steps.enterStep` does.
 */
export async function takeTo(place: Place, page: TourPage, { reload = false } = {}): Promise<Taken> {
  const did: string[] = [];
  let needs = '';
  for (const [, subject] of putsOf(place)) {
    if (page.drawn(subject)) continue;
    if (reload) {
      needs = `${drawnShown(subject)} is not drawn: ↻ draws it`;
      break;
    }
    const why = await page.draw(subject);
    if (why !== null) {
      needs = `${drawnShown(subject)} could not be drawn: ${why}`;
      break;
    }
    did.push(`drew ${drawnShown(subject)}`);
  }
  page.dock.restore();
  const forward = place.stage.forward;
  for (const panelId of [...forward].reverse()) page.dock.show(panelId, panelId === forward[0]);
  return { did, needs };
}

/** What this browser keeps of the box, under `KEPT_KEY`. */
export interface Kept {
  readonly open: boolean;
  /** The place it shows, as `placeKey` writes it. */
  readonly place: string;
  readonly folded: boolean;
  /** Where its top left corner was left, or null before it was dragged. */
  readonly x: number | null;
  readonly y: number | null;
}

export const KEPT_KEY = 'cc:tour';

export const NOTHING_KEPT: Kept = { open: false, place: placeKey(PLACES[0]), folded: false, x: null, y: null };

/**
 * What a kept text holds, read field by field: text that is not an object,
 * or a field of the wrong kind, is taken as not kept, and a place no journey
 * has as the first.
 */
export function keptFrom(text: string | null | undefined): Kept {
  let read: unknown = null;
  try { read = text ? JSON.parse(text) : null; } catch { read = null; }
  if (!read || typeof read !== 'object' || Array.isArray(read)) return NOTHING_KEPT;
  const found = read as Record<string, unknown>;
  const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  return {
    open: found.open === true,
    place: placeKey(placeNamed(typeof found.place === 'string' ? found.place : null)),
    folded: found.folded === true,
    x: number(found.x),
    y: number(found.y),
  };
}

/** The box's head: the journey, the stage's number in it, and its name. */
export function headShown(place: Place): string {
  return `${place.journey.name} · ${place.at + 1}. ${place.stage.label}`;
}

/** A stage's words as a sentence. */
export function wordsShown(stage: Stage): string {
  return `${stage.words[0].toUpperCase()}${stage.words.slice(1)}.`;
}

/** The line what the window did is folded under, or empty where there is nothing to fold. */
export function summaryShown(taken: Taken | null): string {
  if (!taken) return '';
  if (taken.needs) return 'This stage needs something first';
  return taken.did.length > 0 ? 'what the window did' : '';
}
