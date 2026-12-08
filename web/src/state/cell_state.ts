import m from 'mithril';

import { MeiosisCell } from 'meiosis-setup/types';
import { DirectoryNavController } from '../components/codecarto/directory/directory_nav';
import { ConfigManager, DebugManager } from './config_manager';
import { GraphStylingOptions, ParserOptions, GraphRendererType } from './types';
import { GraphData } from '../features/graph';
import { THEME_LABEL_COLOR } from '../features/graph/services/label_color';
import type { TopologyChoices, TopologyProblem } from '../services/topology_service';
import type { SeamProblem } from '../features/estate/seam_client';
import type { CapabilitiesDocument, OverviewDocument, SeamsDocument } from '../features/estate/estate_service';
import type { HarnessDocument } from '../features/estate/run_state';
import type { InteractionsDocument, MachinesDocument } from '../features/estate/interactions';
import type { DesignerDocument } from '../features/estate/designer';
import type { ShowSubjectsDocument, ShowViewsDocument } from '../features/show/show_service';
import type { ShowAddress } from '../features/show/show_address';
import type {
  CargoDocument, CensusDocument, ChrestomathyDocument, ConstructIndex,
} from '../features/cartography/cartography_service';
import { Directory } from '../components/models/source';

export interface ICell extends MeiosisCell<ICellState> {}

export interface ICellState {
  debug: DebugManager;
  config: ConfigManager;
  repo: DirectoryNavController;
  local: DirectoryNavController;
  graphContent: m.Vnode[];
  graphData: GraphData | null;
  /**
   * The Directory object used for the most recent unified parse.
   * Stored so that expand-node calls can reuse the same directory context.
   */
  parseDirectory: Directory | null;
  graphStyling: GraphStylingOptions;
  /**
   * What the harness offers, or null before anybody asked. **Null and empty
   * are different**: null is "not looked yet", an empty list is "the harness
   * answered and has none".
   */
  topologyChoices: TopologyChoices | null;
  /**
   * Why the topology could not be drawn, or null when it could. Held rather
   * than thrown, because a harness that is not running is the ordinary case
   * and the panel has a sentence to show for it.
   */
  topologyProblem: TopologyProblem | null;
  /** The topology currently drawn, so the panel can mark it. */
  topologyKind: string;
  /** The project the archive was read for, when a subject was asked about. */
  topologySubject: string;
  /**
   * The liveness table, or null before anybody asked. The same null-versus-
   * empty rule as `topologyChoices`: null is "not looked yet", a document with
   * no live row is "the server looked and nothing is up".
   */
  estateSeams: SeamsDocument | null;
  /** Why the table could not be read -- only ever this window's own API. */
  estateProblem: SeamProblem | null;
  /** The harness's runs, queue, instructions and states, or null while the
   *  Harness panel is not in the page. */
  harnessReading: HarnessDocument | null;
  harnessProblem: SeamProblem | null;
  /** Who did what at the harness, or null while the Interactions panel is
   *  not in the page. */
  interactionsReading: InteractionsDocument | null;
  interactionsProblem: SeamProblem | null;
  /** The machines the orchestrator's log names, or null while the
   *  Interactions panel is not in the page or the log was not read. */
  machinesReading: MachinesDocument | null;
  /** Every shape the harness declares, or null before the Designer panel asked. */
  designerReading: DesignerDocument | null;
  designerProblem: SeamProblem | null;
  /** Why the composition was not drawn, or null. */
  composeProblem: SeamProblem | null;
  /** Why a conversation's turns were not drawn. */
  threadProblem: SeamProblem | null;
  /** Why the harness's routes were not drawn. */
  coverageProblem: SeamProblem | null;
  /** Why the harness's queue was not drawn, or null. */
  queueProblem: SeamProblem | null;
  /** A kind another panel asked the Compose panel to start from, or empty. */
  composeKind: string;
  /** The registry's declarations as the panel lists them, or null before asked. */
  capabilitiesReading: CapabilitiesDocument | null;
  capabilitiesProblem: SeamProblem | null;
  /** dossier's sections as the panel lists them, or null before asked. */
  overviewReading: OverviewDocument | null;
  overviewProblem: SeamProblem | null;
  /** Every family and project the corpus names, or null before asked. */
  showSubjects: ShowSubjectsDocument | null;
  showProblem: SeamProblem | null;
  /** Which of one project's three views can be drawn, and how. */
  showViews: ShowViewsDocument | null;
  /** The showgraph on the canvas, so the panel can mark it. */
  showAddress: ShowAddress | null;
  /** The workspace the Cargo panel reads, as typed. */
  cargoPath: string;
  /** What the server read there, or null before anybody asked. */
  cargoReading: CargoDocument | null;
  cargoProblem: SeamProblem | null;
  /** Every construct, for the Chrestomathy panel's choice; null before asked. */
  constructIndex: ConstructIndex | null;
  /** Why the construct list could not be read -- its own field, so the reading
   *  of one construct neither clears nor is cleared by it. */
  constructIndexProblem: SeamProblem | null;
  constructChosen: string;
  chrestomathyReading: ChrestomathyDocument | null;
  chrestomathyProblem: SeamProblem | null;
  /** The graph on the canvas, read as the constructs its nodes are; null before read. */
  chrestomathyCensus: CensusDocument | null;
  censusProblem: SeamProblem | null;
  parserOptions: ParserOptions;
  selectedRenderer: GraphRendererType;
  availableLanguages: Record<string, string[]> | null;
  availableLexiconLanguages: string[];
  inputRepoUrl: string;
  prompt: string;
  redraw: () => void;
}

// Used for initial app state
export class CellState implements ICellState {
  public debug = new DebugManager();
  public config = new ConfigManager();
  public repo = new DirectoryNavController(false);
  public local = new DirectoryNavController(true);
  public graphContent: m.Vnode[] = [];
  public graphData: GraphData | null = null;
  public parseDirectory: Directory | null = null;
  public topologyChoices: TopologyChoices | null = null;
  public topologyProblem: TopologyProblem | null = null;
  public topologyKind: string = 'delegation';
  public topologySubject: string = '';
  public estateSeams: SeamsDocument | null = null;
  public estateProblem: SeamProblem | null = null;
  public harnessReading: HarnessDocument | null = null;
  public harnessProblem: SeamProblem | null = null;
  public interactionsReading: InteractionsDocument | null = null;
  public interactionsProblem: SeamProblem | null = null;
  public machinesReading: MachinesDocument | null = null;
  public designerReading: DesignerDocument | null = null;
  public designerProblem: SeamProblem | null = null;
  public composeProblem: SeamProblem | null = null;
  public threadProblem: SeamProblem | null = null;
  public coverageProblem: SeamProblem | null = null;
  public queueProblem: SeamProblem | null = null;
  public composeKind: string = '';
  public capabilitiesReading: CapabilitiesDocument | null = null;
  public capabilitiesProblem: SeamProblem | null = null;
  public overviewReading: OverviewDocument | null = null;
  public overviewProblem: SeamProblem | null = null;
  public showSubjects: ShowSubjectsDocument | null = null;
  public showProblem: SeamProblem | null = null;
  public showViews: ShowViewsDocument | null = null;
  public showAddress: ShowAddress | null = null;
  public cargoPath: string = '';
  public cargoReading: CargoDocument | null = null;
  public cargoProblem: SeamProblem | null = null;
  public constructIndex: ConstructIndex | null = null;
  public constructIndexProblem: SeamProblem | null = null;
  public constructChosen: string = 'type.product';
  public chrestomathyReading: ChrestomathyDocument | null = null;
  public chrestomathyProblem: SeamProblem | null = null;
  public chrestomathyCensus: CensusDocument | null = null;
  public censusProblem: SeamProblem | null = null;
  public graphStyling: GraphStylingOptions = {
    layout: 'spring_layout',
    enablePhysics: true,
    chargeStrength: -350,
    linkDistance: 120,
    nodeSize: 4,
    nodeOpacity: 0.75,
    nodeBorderWidth: 0,
    nodeColorOverride: undefined,
    edgeWidth: 1.5,
    edgeOpacity: 0.7,
    edgeColor: '#666666',
    edgeStyle: 'solid',
    showNodeLabels: false,
    showEdgeLabels: false,
    labelSize: 9,
    labelColor: THEME_LABEL_COLOR,
    backgroundColor: 'transparent',
    interactionProfile: 'default',
  };
  public parserOptions: ParserOptions = {
    fileExtensions: [],
    annotateLexicon: false,
  };
  public selectedRenderer: GraphRendererType = 'd3';
  public availableLanguages: Record<string, string[]> | null = null;
  public availableLexiconLanguages: string[] = [];
  public inputRepoUrl: string = '';
  public prompt: string = '';
  public redraw: () => void = () => {
    m.redraw();
  };
}
