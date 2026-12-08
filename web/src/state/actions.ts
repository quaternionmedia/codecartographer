import m from 'mithril';
import type { Patch } from 'meiosis-setup/types';
import { StateController } from '../state/state_controller';
import type { ICellState } from './cell_state';
import { PlotService } from '../services/plot_service';
import { TopologyService } from '../services/topology_service';
import type { TopologyChoices, TopologyProblem, TopologyRequest } from '../services/topology_service';
import { EstateService } from '../features/estate/estate_service';
import type { CapabilitiesDocument, DrawRequest, OverviewDocument, SeamsDocument } from '../features/estate/estate_service';
import type { Chosen } from '../features/estate/threads';
import { ShowService } from '../features/show/show_service';
import type { ShowSubjectsDocument, ShowViewsDocument } from '../features/show/show_service';
import type { ShowAddress } from '../features/show/show_address';
import { isProblem } from '../features/estate/seam_client';
import { CartographyService } from '../features/cartography/cartography_service';
import { CartographyActions, settlePatch } from '../features/cartography/cartography_actions';
import type { SeamOutcome, SeamProblem } from '../features/estate/seam_client';
import { RepoService } from '../features/repository';
import { RepoTree } from '../features/repository/repo_tree';
import { GraphData } from '../features/graph';
import { GraphStylingOptions } from './types';
import { GraphRendererRegistry } from '../features/graph/services/renderers';
import { Directory, RawFile, RawFolder, RepoInfo } from '../components/models/source';
import { logger } from '../core/logger';
import { backendLayoutName } from '../features/graph/services/layout_names';
import { localTree } from '../features/repository/local_tree';
import { THEME_LABEL_COLOR } from '../features/graph/services/label_color';
import { parseNotes } from '../features/graph/services/parse_notes';
import { LatestPlot } from './latest_plot';
import type { PlotTicket } from './latest_plot';

// The menu's registry name, as the backend spells it. One rule in
// `layout_names.ts`; this used to be a private table here that fell back to
// 'Spring' for any name it did not list.
const convertLayoutToBackend = backendLayoutName;

/**
 * Plot Actions - handles all graph/visualization related operations
 * Extracts business logic from components into a dedicated module
 */
export class PlotActions {
  /** The Cargo and Chrestomathy panels' reads and draws. */
  public readonly cartography: CartographyActions;
  /** The Open panel's plots, each drawn only while it is the latest asked for (`latest_plot.ts`). */
  private readonly plots: LatestPlot;

  constructor(private stateController: StateController) {
    const controller = stateController;
    this.plots = new LatestPlot(() => controller.clear());
    this.cartography = new CartographyActions(
      {
        get state() { return controller.state; },
        update: (patch) => controller.update(patch as Patch<ICellState>),
        redraw: () => controller.redraw(),
        clear: () => controller.clear(),
        plot: (document) => this.handlePlotData(document),
        layout: () => this._layout(),
      },
      {
        cargoData: (path) => CartographyService.cargoData(controller.api.cargo, path),
        cargoGraph: (request) => CartographyService.cargoGraph(controller.api.cargo, request),
        constructs: () => CartographyService.constructs(controller.api.lexicon),
        chrestomathy: (construct) => CartographyService.chrestomathy(controller.api.lexicon, construct),
        chrestomathyGraph: (construct, layout) =>
          CartographyService.chrestomathyGraph(controller.api.lexicon, construct, layout),
        census: (nodes) => CartographyService.census(controller.api.lexicon, nodes),
      },
    );
  }

  /**
   * Process plot data from backend and update state
   * Auto-detects format and uses appropriate renderer
   */
  handlePlotData(data: unknown): void {
    logger.debug('PlotActions.handlePlotData - raw data:', data);

    if (!data) {
      logger.error('PlotActions.handlePlotData - data is null');
      return;
    }

    // Auto-detect and select appropriate renderer
    const renderer = GraphRendererRegistry.findForData(data);

    if (!renderer) {
      logger.error('PlotActions.handlePlotData - no suitable renderer found for data format');
      return;
    }

    logger.info(`PlotActions.handlePlotData - using renderer: ${renderer.name} (${renderer.type})`);

    // Store data and render based on type
    if (renderer.type === 'd3' || renderer.type === 'gravis') {
      // For graph-based renderers, store data in state for re-rendering
      this.renderGraphData(data as GraphData);
    } else {
      // For notebook/HTML renderers, render directly
      this.renderWithRenderer(renderer, data);
    }
  }

  /**
   * Render data using a specific renderer (for notebook/HTML renderers)
   */
  private renderWithRenderer(renderer: ReturnType<typeof GraphRendererRegistry.findForData>, data: unknown): void {
    if (!renderer) return;

    // Create container element
    const container = m('div.graph_content.graphRenderer', {
      oncreate: (vnode: m.VnodeDOM) => {
        const element = vnode.dom as HTMLElement;
        element.style.height = '100%';
        element.style.width = '100%';

        try {
          renderer.render(element, data);
        } catch (error) {
          logger.error('Error rendering with renderer:', error);
          element.innerHTML = '<div style="padding: 20px; color: red;">Error rendering visualization. Check console for details.</div>';
        }
      }
    });

    this.stateController.updatePlotFrame([container]);
  }

  /**
   * Render graph data using client-side D3 renderer
   */
  private renderGraphData(graphData: GraphData): void {
    logger.info('PlotActions.renderGraphData - rendering client-side:', graphData.metadata);

    // Store graph data in state so we can re-render when styling changes.
    // **REPLACE, NEVER MERGE.** `update` is a mergerino patch: `{graphData}`
    // deep-merges into the previous graph, and `graph.nodes` is keyed by id, so
    // every plot drew the union of itself and everything before it.
    this.stateController.replaceGraphData(graphData);

    // Create the graph vnode
    this.createGraphVnode();
  }

  /**
   * Create vnode for the system renderer.
   * Does not require graph data — the selected SystemDefinition brings its
   * own diagram and demo; 'moat' (derived from the sibling clone) is the
   * default, PAM remains selectable.
   */
  public createSystemVnode(): void {
    const styling     = this.stateController.state.graphStyling;
    const httpBase    = this.stateController.api.base;
    const wsBase      = httpBase.replace(/^http/, 'ws');
    const systemStyling = {
      ...styling,
      systemId:      styling.systemId ?? 'moat',
      systemWsBase:  wsBase,
      systemHttpBase: httpBase,
      // Legacy fields kept for backwards compatibility
      pamHttpBase:   `${httpBase}/pam`,
      pamWsUrl:      `${wsBase}/pam/ws/live`,
    };

    const renderer = GraphRendererRegistry.get('system');
    const container = m('div.graph_content.graphRenderer', {
      key: `system-${Date.now()}`,
      oncreate: (vnode: m.VnodeDOM) => {
        const element = vnode.dom as HTMLElement;
        element.style.height = '100%';
        element.style.width  = '100%';
        renderer.render(element, null, systemStyling);
      },
    });
    this.stateController.updatePlotFrame([container]);
  }

  /**
   * Create graph vnode from stored graph data
   * This can be called when graph data changes OR when styling changes
   */
  public createGraphVnode(): void {
    // System renderer has its own built-in demo — no graph data required
    const selectedRenderer = this.stateController.state.selectedRenderer;
    if (selectedRenderer === 'system') {
      this.createSystemVnode();
      return;
    }

    const graphData = this.stateController.state.graphData;
    if (!graphData) {
      logger.warn('createGraphVnode called but no graph data in state');
      return;
    }

    // Special handling for notebook renderer - needs async HTML conversion
    if (selectedRenderer === 'notebook') {
      this.createNotebookVnode(graphData);
      return;
    }

    // Render function that can be called on create and update
    const renderGraph = (element: HTMLElement) => {
      // Get fresh styling options from state
      const stylingOptions = this.stateController.state.graphStyling;
      console.log('[VISUAL] renderGraph called with styling:', JSON.stringify(stylingOptions));
      logger.debug('PlotActions.createGraphVnode - rendering with styling:', stylingOptions);

      // Set minimum height if not set by CSS
      if (!element.style.height) {
        element.style.height = '100%';
        element.style.width = '100%';
      }

      // Use renderer registry to get appropriate renderer
      try {
        // Priority 1: Use user-selected renderer from state
        let renderer;

        if (selectedRenderer) {
          try {
            renderer = GraphRendererRegistry.get(selectedRenderer);
            logger.debug(`Using user-selected renderer: ${renderer.name} (${selectedRenderer})`);
          } catch (error) {
            logger.warn(`Selected renderer '${selectedRenderer}' not found, falling back...`);
          }
        }

        // Priority 2: Try to get renderer by type from metadata
        if (!renderer && graphData.metadata?.type) {
          try {
            renderer = GraphRendererRegistry.get(graphData.metadata.type);
            logger.debug(`Using metadata renderer type: ${graphData.metadata.type}`);
          } catch {
            logger.warn(`Renderer type '${graphData.metadata.type}' not found, auto-detecting...`);
          }
        }

        // Priority 3: Fall back to auto-detection
        if (!renderer) {
          renderer = GraphRendererRegistry.findForData(graphData);
          logger.debug(`Auto-detected renderer: ${renderer?.name}`);
        }

        // Priority 4: Final fallback to default (D3)
        if (!renderer) {
          logger.warn('No suitable renderer found, using default (D3)');
          renderer = GraphRendererRegistry.getDefault();
        }

        logger.info(`Rendering with: ${renderer.name} (${renderer.type})`);
        renderer.render(element, graphData, stylingOptions);
      } catch (error) {
        logger.error('Error rendering graph:', error);
        element.innerHTML = '<div style="padding: 20px; color: red;">Error rendering graph. Check console for details.</div>';
      }
    };

    // Create container element for rendering
    // Use renderer + layout + timestamp as key to force re-render when they change
    // Timestamp ensures Mithril always sees a new key and re-creates the element
    const renderKey = `${this.stateController.state.selectedRenderer}-${this.stateController.state.graphStyling.layout}-${Date.now()}`;

    const container = m('div.graph_content.graphRenderer', {
      key: renderKey,
      oncreate: (vnode: m.VnodeDOM) => {
        renderGraph(vnode.dom as HTMLElement);
      }
    });

    this.stateController.updatePlotFrame([container]);
  }

  /**
   * Create vnode for notebook renderer by converting GraphData to HTML via backend
   */
    private createNotebookVnode(graphData: GraphData): void {
      const stylingOptions = this.stateController.state.graphStyling;
      const layout = convertLayoutToBackend(stylingOptions.layout);
      const themedGraphData = this.applyThemeToGraphData(graphData, stylingOptions);

    // Show loading state while fetching HTML
    const loadingContainer = m('div.graph_content.graphRenderer', {
      key: `notebook-loading-${Date.now()}`,
    }, m('div', { style: 'padding: 40px; text-align: center; color: var(--c-text, #ccc);' }, [
      m('p', '⏳ Converting graph to HTML...'),
      m('p', { style: 'font-size: 0.9em; opacity: 0.7;' }, 'This may take a moment for large graphs.'),
    ]));
    this.stateController.updatePlotFrame([loadingContainer]);

    // Fetch HTML from backend
      PlotService.renderToHtml(this.stateController.api.plotter, themedGraphData, layout)
        .then((htmlData) => {
        if (!htmlData) {
          logger.error('Failed to convert graph to HTML');
          const errorContainer = m('div.graph_content.graphRenderer', {
            key: `notebook-error-${Date.now()}`,
          }, m('div', { style: 'padding: 40px; text-align: center; color: var(--c-error, #ff6b6b);' }, [
            m('h3', '❌ Failed to render'),
            m('p', 'Could not convert graph data to HTML.'),
            m('p', 'Try selecting D3 or Gravis renderer instead.'),
          ]));
          this.stateController.updatePlotFrame([errorContainer]);
          return;
        }

        // Get notebook renderer and render the HTML
          const renderer = GraphRendererRegistry.get('notebook');

        const container = m('div.graph_content.graphRenderer', {
          key: `notebook-${Date.now()}`,
          oncreate: (vnode: m.VnodeDOM) => {
            const element = vnode.dom as HTMLElement;
            element.style.height = '100%';
            element.style.width = '100%';
            renderer.render(element, htmlData, stylingOptions);
          }
        });
        this.stateController.updatePlotFrame([container]);
        m.redraw();
      })
      .catch((error) => {
        logger.error('Error converting graph to HTML:', error);
        const errorContainer = m('div.graph_content.graphRenderer', {
          key: `notebook-error-${Date.now()}`,
        }, m('div', { style: 'padding: 40px; text-align: center; color: var(--c-error, #ff6b6b);' }, [
          m('h3', '❌ Error'),
          m('p', 'An error occurred while rendering.'),
          m('p', { style: 'font-size: 0.9em;' }, String(error)),
        ]));
        this.stateController.updatePlotFrame([errorContainer]);
        });
    }

    private applyThemeToGraphData(
      graphData: GraphData,
      styling: GraphStylingOptions
    ): GraphData {
      const themed = this.cloneGraphData(graphData);
      const palette = this.getThemePalette(styling);
      const nodeColorOverride = styling.nodeColorOverride;
      const defaultLabelColor = THEME_LABEL_COLOR;
      const defaultEdgeColor = '#666666';
      const normalizeColor = (value?: string): string => (value || '').trim().toLowerCase();
      const resolveThemeColor = (value: string | undefined, fallback: string, defaultValue?: string): string => {
        if (!value) return fallback;
        if (defaultValue && normalizeColor(value) === normalizeColor(defaultValue)) {
          return fallback;
        }
        return value;
      };
      const labelColor = resolveThemeColor(styling.labelColor, palette.font, defaultLabelColor);
      const edgeColor = resolveThemeColor(styling.edgeColor, palette.muted, defaultEdgeColor);

      const resolveNodeColor = (kind?: string, type?: string): string => {
        if (nodeColorOverride) return nodeColorOverride;

        const combined = `${kind || ''} ${type || ''}`.toLowerCase();
        if (combined.includes('function')) return palette.secondary;
        if (combined.includes('class')) return palette.accent;
        if (combined.includes('module') || combined.includes('file')) return palette.accent;
        // Red is the theme's error colour, kept for what is to be noticed.
        if (combined.includes('import') || combined.includes('dependency')) return palette.warning;
        if (combined.includes('call')) return palette.muted;
        if (combined.includes('variable') || combined.includes('literal')) return palette.disabled;
        if (combined.includes('control') || combined.includes('if') || combined.includes('for') || combined.includes('while') || combined.includes('try') || combined.includes('loop')) {
          return palette.warning;
        }
        return palette.secondary;
      };

      if (Array.isArray(themed.graph.nodes)) {
        themed.graph.nodes.forEach((node) => {
          const metadata = (node as Record<string, unknown>).metadata as Record<string, unknown> | undefined;
          const kind = (metadata?.kind as string | undefined) || (node as Record<string, unknown>).kind as string | undefined;
          const type = (metadata?.type as string | undefined) || (node as Record<string, unknown>).type as string | undefined;
          const color = resolveNodeColor(kind, type);
          (node as Record<string, unknown>).color = color;
          if (metadata) {
            metadata.color = color;
          }
        });
      } else {
        Object.values(themed.graph.nodes).forEach((nodeData) => {
          if (!nodeData || typeof nodeData !== 'object') return;
          const record = nodeData as Record<string, unknown>;
          const metadata = (record.metadata as Record<string, unknown>) || {};
          record.metadata = metadata;
          const kind = (metadata.kind as string | undefined) || (record.kind as string | undefined);
          const type = (metadata.type as string | undefined) || (record.type as string | undefined);
          const color = resolveNodeColor(kind, type);
          record.color = color;
          metadata.color = color;
        });
      }

      themed.graph.edges.forEach((edge) => {
        if (edge && typeof edge === 'object') {
          (edge as Record<string, unknown>).color = edgeColor;
        }
      });

      themed.metadata.background_color = palette.background;
      themed.metadata.edge_color = edgeColor;
      themed.metadata.node_label_color = labelColor;
      themed.metadata.edge_label_color = labelColor;
      themed.metadata.arrow_color = edgeColor;

      return themed;
    }

    private getThemePalette(styling?: GraphStylingOptions): {
      secondary: string;
      accent: string;
      muted: string;
      warning: string;
      error: string;
      disabled: string;
      background: string;
      font: string;
    } {
      const rootStyles = getComputedStyle(document.documentElement);
      const themeBackground = rootStyles.getPropertyValue('--c-primary').trim() || '#0a0a0a';
      return {
        secondary: rootStyles.getPropertyValue('--c-secondary').trim() || '#00ff41',
        accent: rootStyles.getPropertyValue('--c-accent').trim() || '#00d4ff',
        muted: rootStyles.getPropertyValue('--c-font-muted').trim() || '#00aa2a',
        warning: rootStyles.getPropertyValue('--c-warning').trim() || '#ffcc00',
        error: rootStyles.getPropertyValue('--c-error').trim() || '#ff3333',
        disabled: rootStyles.getPropertyValue('--c-disabled').trim() || '#333333',
        font: rootStyles.getPropertyValue('--c-font').trim() || '#00ff41',
        background: (styling?.backgroundColor && styling.backgroundColor !== 'transparent')
          ? styling.backgroundColor
          : themeBackground,
      };
    }

    private cloneGraphData(graphData: GraphData): GraphData {
      if (typeof structuredClone === 'function') {
        return structuredClone(graphData);
      }
      return JSON.parse(JSON.stringify(graphData)) as GraphData;
    }

  /**
   * Fetch the registered language extensions and store in state.
   * Non-fatal: called on startup; failure is silently ignored.
   */
  async initializeLanguages(): Promise<void> {
    try {
      const langs = await PlotService.fetchLanguages(this.stateController.api.parse);
      if (langs) this.stateController.update({ availableLanguages: langs });
    } catch {
      // non-fatal — backend may not be running yet
    }
  }

  /**
   * Fetch languages that have a Lexicon (abstraction-layer ontology) and
   * store in state, for the "Load Lexicon" language picker.
   * Non-fatal: called on startup; failure is silently ignored.
   */
  async initializeLexiconLanguages(): Promise<void> {
    try {
      const langs = await PlotService.fetchLexiconLanguages(this.stateController.api.lexicon);
      this.stateController.update({ availableLexiconLanguages: langs });
    } catch {
      // non-fatal — backend may not be running yet
    }
  }

  /**
   * Load and display a language's standalone Lexicon graph (Option A —
   * see docs/architecture.md, Lexicons and the construct vocabulary).
   * Switchable: grows automatically as more languages get a lexicon YAML,
   * no frontend change needed. Resolves true when it was drawn, false when
   * another plot was asked for before it answered.
   */
  async loadLexicon(language: string): Promise<boolean> {
    try {
      return await this.plots.plot(
        () => PlotService.plotLexicon(this.stateController.api.lexicon, language),
        (data) => this.handlePlotData(data),
      );
    } catch (error) {
      console.error(`Failed to load ${language} lexicon:`, error);
      throw error;
    }
  }

  /**
   * Load and display demo visualization. Resolves true when it was drawn,
   * false when another plot was asked for before it answered.
   */
  async loadDemo(): Promise<boolean> {
    try {
      const layout = convertLayoutToBackend(this.stateController.state.graphStyling.layout);
      return await this.plots.plot(
        () => PlotService.loadDemo(this.stateController.api.plotter, layout),
        (data) => this.handlePlotData(data),
      );
    } catch (error) {
      console.error('Failed to load demo:', error);
      throw error;
    }
  }

  /**
   * Plot a topology from the harness.
   *
   * **GOES THROUGH `handlePlotData` LIKE EVERY OTHER PLOT.** A topology is
   * graph data; the only thing that makes it unusual is that some of its edges
   * were never measured, and that travels in the graph metadata. Giving it its
   * own render path would have meant a second renderer, second styling and a
   * second set of extensions to keep in step. Resolves true when it drew,
   * false when the harness answered a problem, which the panel shows.
   */
  async loadTopology(request: TopologyRequest = {}): Promise<boolean> {
    this.stateController.clear();
    try {
      const layout = convertLayoutToBackend(
        this.stateController.state.graphStyling.layout,
      );
      const found = await TopologyService.load(
        this.stateController.api.topology,
        { ...request, layout: request.layout ?? layout },
      );

      if (TopologyService.isProblem(found)) {
        // **NOT AN EMPTY GRAPH.** The harness being down is the ordinary case,
        // and an empty canvas would state that this topology has nothing in it
        // -- a different claim, and a false one.
        this.stateController.update({ topologyProblem: found as TopologyProblem });
        // **AND REDRAW.** `update` changes state and does not repaint. Mithril
        // repaints by itself after a DOM event handler, which is why every
        // other action here appears to work without this -- but an `oninit`
        // that awaits resolves outside any handler, so the panel kept showing
        // "asking the harness..." after the answer had already arrived.
        this.stateController.redraw();
        logger.warn('PlotActions.loadTopology - ' + (found as TopologyProblem).problem);
        return false;
      }

      this.stateController.update({ topologyProblem: null });
      this.handlePlotData(found);
      this.stateController.redraw();
      return true;
    } catch (error) {
      logger.error('Failed to load topology:', error);
      throw error;
    }
  }

  /** Fill the topology picker from whatever the harness actually offers. */
  async loadTopologyChoices(): Promise<void> {
    // **A THROW MUST BECOME A VISIBLE PROBLEM, NEVER A SILENT ONE.** This had
    // no handler, so a `TypeError` inside the service rejected the promise, the
    // panel's `catch` swallowed it, and the panel showed "asking the harness…"
    // for as long as it stayed open -- with a successful 200 in the network
    // log. A pending state that no failure can clear is a state nothing exits.
    let found;
    try {
      found = await TopologyService.available(this.stateController.api.topology);
    } catch (error) {
      logger.error('PlotActions.loadTopologyChoices - ', error);
      this.stateController.update({
        topologyChoices: null,
        topologyProblem: {
          unreachable: true,
          problem: 'the front end failed while reading the answer',
          remedy: String((error as Error)?.message ?? error),
          where: this.stateController.api.topology + '/available',
        } as TopologyProblem,
      });
      this.stateController.redraw();
      return;
    }
    if (TopologyService.isProblem(found)) {
      this.stateController.update({
        topologyProblem: found as TopologyProblem,
        topologyChoices: null,
      });
      this.stateController.redraw();
      return;
    }
    this.stateController.update({
      topologyChoices: found as TopologyChoices,
      topologyProblem: null,
    });
    this.stateController.redraw();
  }

  // --- the estate: seams, capabilities, overview -----------------------------
  //
  // **EVERY ONE OF THESE GOES THROUGH `handlePlotData` WHEN IT DRAWS**, like the
  // topology above and for the same reason. What differs per seam is only which
  // state fields hold its reading and its problem, so each pair below is the
  // same shape with different names, and the shape is `seam_client`'s four
  // outcomes: the window's own API down, the seam unreachable, the seam present
  // and unreadable, or a document.

  /** The liveness table. Only this window's own API can fail here. */
  async loadSeams(): Promise<void> {
    const found = await EstateService.seams(this.stateController.api.estate);
    if (isProblem(found)) {
      this.stateController.update({ estateSeams: null, estateProblem: found.problem });
    } else {
      this.stateController.update({
        estateSeams: found.document as unknown as SeamsDocument,
        estateProblem: null,
      });
    }
    this.stateController.redraw();
  }

  /** The harness's runs, queue, instructions and states. Draws nothing. */
  async loadHarnessReading(): Promise<void> {
    const found = await EstateService.harnessData(this.stateController.api.harness);
    this._settle(found, 'harnessReading', 'harnessProblem');
  }

  /** The harness's interactions, by name, way in and time. Draws nothing. */
  async loadHarnessInteractions(): Promise<void> {
    const found = await EstateService.harnessInteractions(this.stateController.api.harness);
    this._settle(found, 'interactionsReading', 'interactionsProblem');
  }

  /**
   * The machines the orchestrator's log names. Draws nothing. A read that
   * fails leaves no reading and holds no problem: the interactions' own read
   * says when this window's server is not answering.
   */
  async loadHarnessMachines(): Promise<void> {
    const found = await EstateService.harnessMachines(this.stateController.api.harness);
    this.stateController.update({
      machinesReading: isProblem(found) ? null : found.document,
    } as unknown as Patch<ICellState>);
    this.stateController.redraw();
  }

  /**
   * The harness's interactions as a graph, on the canvas. Resolves whether it
   * drew (`_draw`). With `keep`, the graph on the canvas stays until the new
   * one arrives, and stays if none does.
   */
  async drawInteractions(request: DrawRequest = {}, keep = false): Promise<boolean> {
    if (!keep) this.stateController.clear();
    const found = await EstateService.harnessGraph(
      this.stateController.api.harness,
      { ...request, layout: request.layout ?? this._layout() },
    );
    return this._draw(found, 'interactionsProblem');
  }

  /**
   * The harness's routes against this window's as a graph, on the canvas,
   * by `layout` or the one Graph Settings holds. Resolves whether it drew.
   */
  async drawCoverage(layout?: string): Promise<boolean> {
    this.stateController.clear();
    const found = await EstateService.coverageGraph(this.stateController.api.harness, layout ?? this._layout());
    return this._draw(found, 'coverageProblem');
  }

  /**
   * What each other surface calls of the harness against this window's
   * routes and panels, on the canvas, by `layout` or the one Graph Settings
   * holds. Resolves whether it drew.
   */
  async drawSurfaces(layout?: string): Promise<boolean> {
    this.stateController.clear();
    const found = await EstateService.surfacesGraph(this.stateController.api.harness, layout ?? this._layout());
    return this._draw(found, 'coverageProblem');
  }

  /**
   * The questions the harness holds as a graph, on the canvas, by `layout` or
   * the one Graph Settings holds. Resolves whether it drew (`_draw`). With
   * `keep`, the graph on the canvas stays until the new one arrives.
   */
  async drawQueue(layout?: string, keep = false): Promise<boolean> {
    if (!keep) this.stateController.clear();
    const found = await EstateService.queueGraph(this.stateController.api.harness, layout ?? this._layout());
    return this._draw(found, 'queueProblem');
  }

  /**
   * One conversation's turns as a graph, on the canvas, by `layout` or the
   * one Graph Settings holds. Resolves whether it drew (`_draw`). With
   * `keep`, the graph on the canvas stays until the new one arrives.
   */
  async drawThread(chosen: Chosen, layout?: string, keep = false): Promise<boolean> {
    if (!keep) this.stateController.clear();
    const found = await EstateService.threadGraph(this.stateController.api.harness, chosen, layout ?? this._layout());
    return this._draw(found, 'threadProblem');
  }

  /** Every shape the harness declares and whether it could run. Draws nothing. */
  async loadDesignerReading(): Promise<void> {
    const found = await EstateService.designerData(this.stateController.api.designer);
    this._settle(found, 'designerReading', 'designerProblem');
  }

  /** The shapes against their needs, on the canvas. Resolves whether it drew (`_draw`). */
  async drawDesigner(request: DrawRequest = {}): Promise<boolean> {
    this.stateController.clear();
    const found = await EstateService.designerGraph(this.stateController.api.designer, request);
    return this._draw(found, 'designerProblem');
  }

  /** Saved designs and the draft against what each references, on the canvas (`_draw`). */
  async drawComposition(asked: string): Promise<boolean> {
    this.stateController.clear();
    const found = await EstateService.compositionGraph(this.stateController.api.designer, asked);
    return this._draw(found, 'composeProblem');
  }

  /** The registry's declarations, for the panel's list. Draws nothing. */
  async loadCapabilitiesReading(): Promise<void> {
    const found = await EstateService.capabilitiesData(this.stateController.api.capabilities);
    this._settle(found, 'capabilitiesReading', 'capabilitiesProblem');
  }

  /** The registry as a graph, on the canvas. Resolves whether it drew (`_draw`). */
  async drawCapabilities(request: DrawRequest = {}): Promise<boolean> {
    this.stateController.clear();
    const found = await EstateService.capabilitiesGraph(
      this.stateController.api.capabilities,
      { ...request, layout: request.layout ?? this._layout() },
    );
    return this._draw(found, 'capabilitiesProblem');
  }

  /**
   * Every family and project the corpus names, for the Show panel. Asked for
   * again while the first ask is out -- a second panel mounting at boot --
   * it is the same ask.
   */
  loadShowSubjects(): Promise<void> {
    this._subjectsAsked ??= ShowService.subjects(this.stateController.api.show)
      .then((found) => this._settle(found, 'showSubjects', 'showProblem'))
      .finally(() => { this._subjectsAsked = null; });
    return this._subjectsAsked;
  }

  private _subjectsAsked: Promise<void> | null = null;

  /**
   * Which of a project's views can be drawn here. Draws nothing. An answer
   * for a project other than the drawing asked for by then is dropped: open
   * one project and then another, and the first's views, answering last, were
   * shown under the second's trail.
   */
  async loadShowViews(project: string): Promise<void> {
    this.stateController.update({ showViews: null });
    const found = await ShowService.views(this.stateController.api.show, project);
    const named = isProblem(found) ? project : String(found.document.name ?? project);
    const asked = this.stateController.state.showAddress;
    if (asked?.kind !== 'project' || asked.name !== named) return;
    this._settle(found, 'showViews', 'showProblem');
  }

  /**
   * A showgraph's estate view -- the index, a family or a project -- on the
   * canvas. Resolves whether it drew, as the other estate draws do, so the
   * canvas is brought forward only over a graph and never over the problem.
   *
   * **THROUGH THE LATEST-PLOT TICKET**, as the Open panel's plots are: click
   * every family, cold and two seconds slow, then a family, and the family was
   * drawn and then every family over it. `current` is the place the drawing
   * took when it was asked for (`openShow`); the address is set only when the
   * answer is shown.
   */
  async drawShow(address: ShowAddress, request: DrawRequest = {}, current?: PlotTicket): Promise<boolean> {
    let drew = false;
    const shown = await this.plots.plot(
      () => ShowService.graph(this.stateController.api.show, address,
        { ...request, layout: request.layout ?? this._layout() }).then((found) => {
        // The whole corpus with no names: every node, and nothing written over them.
        if (address.kind === 'index' && address.view === 'full' && found.kind === 'ok') {
          const metadata = (found.document.metadata ?? {}) as Record<string, unknown>;
          found.document.metadata = { ...metadata, names: false };
        }
        return found;
      }),
      (found) => {
        this.stateController.update({ showAddress: address });
        drew = this._draw(found, 'showProblem');
      },
      current,
    );
    return shown && drew;
  }

  /**
   * The latest place, taken now by a drawing that reads something before it
   * plots (`LatestPlot.ticket`). Every answer still out is dropped from here.
   */
  takePlot(): PlotTicket {
    return this.plots.ticket();
  }

  /** dossier's sections, for the panel's list. Draws nothing. */
  async loadOverviewReading(seam?: string): Promise<void> {
    const found = await EstateService.overviewData(this.stateController.api.overview, seam);
    this._settle(found, 'overviewReading', 'overviewProblem');
  }

  /** dossier's reading as a graph, on the canvas. Resolves whether it drew (`_draw`). */
  async drawOverview(request: DrawRequest = {}): Promise<boolean> {
    this.stateController.clear();
    const found = await EstateService.overviewGraph(
      this.stateController.api.overview,
      { ...request, layout: request.layout ?? this._layout() },
    );
    return this._draw(found, 'overviewProblem');
  }

  // --- code cartography: a Cargo workspace, and the chrestomathy ------------
  //
  // The same four outcomes and the same two fields per reading as the estate
  // above, sequenced in `cartography_actions.ts` -- pure, and tested under
  // `node --test` -- through `this.cartography`, which the constructor hands
  // the state, the canvas and the routes -- the census of the canvas too.

  private _layout(): string {
    return convertLayoutToBackend(this.stateController.state.graphStyling.layout);
  }

  /** Put a document in one field and clear the other, or the reverse (`settlePatch`). */
  private _settle(
    found: SeamOutcome,
    readingField: 'capabilitiesReading' | 'overviewReading' | 'showSubjects' | 'showViews' | 'harnessReading'
      | 'interactionsReading' | 'designerReading',
    problemField: 'capabilitiesProblem' | 'overviewProblem' | 'showProblem' | 'harnessProblem'
      | 'interactionsProblem' | 'designerProblem',
  ): void {
    if (isProblem(found)) logger.warn(`PlotActions.${readingField} - ${found.problem.problem}`);
    this.stateController.update(settlePatch(found, readingField, problemField) as Patch<ICellState>);
    this.stateController.redraw();
  }

  /**
   * Draw a seam's graph, or hold its problem.
   *
   * **NOT AN EMPTY GRAPH.** A seam being absent is the ordinary case, and an
   * empty canvas would state that the estate holds nothing -- a different
   * claim, and a false one. **AND REDRAW**: `update` changes state without
   * repainting, and this resolves outside any DOM handler.
   *
   * True when it drew, false when it holds the problem: the panel brings the
   * canvas forward only on a draw, or the canvas covers the problem view.
   */
  private _draw(
    found: SeamOutcome,
    problemField: 'capabilitiesProblem' | 'overviewProblem' | 'showProblem' | 'interactionsProblem'
      | 'designerProblem' | 'composeProblem' | 'threadProblem' | 'coverageProblem' | 'queueProblem',
  ): boolean {
    const patch: Record<string, unknown> = {};
    if (isProblem(found)) {
      patch[problemField] = found.problem as SeamProblem;
      this.stateController.update(patch);
      this.stateController.redraw();
      logger.warn(`PlotActions.${problemField} - ${found.problem.problem}`);
      return false;
    }
    patch[problemField] = null;
    this.stateController.update(patch);
    this.handlePlotData(found.document);
    this.stateController.redraw();
    return true;
  }

  /**
   * Plot added files as one directory, every file given, at `depth`, via
   * /parse/unified. Resolves to what the parse said it could not read
   * (`parse_notes.ts`), for the caller to say; null when another plot was
   * asked for before it answered, and its answer was dropped.
   */
  async plotUploads(files: RawFile[], depth: number): Promise<string[] | null> {
    try {
      const layout = convertLayoutToBackend(this.stateController.state.graphStyling.layout);
      const opts   = this.stateController.state.parserOptions;
      const exts   = opts.fileExtensions.length > 0 ? opts.fileExtensions : null;
      const size   = files.reduce((total, f) => total + f.size, 0);
      // As the folders they were added in: a folder's `src/` stays `src/`.
      const dir    = new Directory(new RepoInfo(), files.length, localTree(files, 'upload') as RawFolder);
      let notes: string[] = [];
      const drawn = await this.plots.plot(
        async () => {
          const data = await PlotService.plotUnified(
            this.stateController.api.parse, dir, depth, exts, layout, undefined, opts.annotateLexicon
          );
          if (!data) throw new Error('No data returned from parse/unified');
          return data;
        },
        (data) => {
          this.stateController.update({ parseDirectory: dir });
          this.handlePlotData(data);
          notes = parseNotes(data);
        },
      );
      return drawn ? notes : null;
    } catch (error) {
      console.error('Failed to plot uploaded files:', error);
      throw error;
    }
  }

  /** A stream has begun on the canvas: an answer the Open panel still waits for is dropped. */
  supersedePlots(): void {
    this.plots.supersede();
  }
}

/**
 * Repository Actions - handles GitHub repository operations
 */
export class RepoActions {
  /** Folder reads and Expand All, merged in the order they answer (`repo_tree.ts`). */
  private readonly tree: RepoTree;

  constructor(private stateController: StateController) {
    const controller = stateController;
    this.tree = new RepoTree(
      {
        get shown() { return controller.repo.content; },
        show: (tree) => controller.updateRepoContent(tree),
      },
      {
        subtree: (url, path) => RepoService.getSubtree(url, path, controller.api.repoReader),
        expandAll: (url, maxDepth) => RepoService.expandAllTree(url, controller.api.repoReader, maxDepth),
      },
    );
  }

  /**
   * Fetch and load a GitHub repository
   */
  async fetchRepository(url: string): Promise<void> {
    // **NO `clear()` HERE, AND THAT IS SETTLED RATHER THAN PENDING.** Every
    // caller starts the stream first and then calls this to fill the file
    // tree -- `onRepoSubmit`, `loadGraphbaseBookmark` and `onLoadFromCache`
    // all in that order. `clear()` nulls `graphData`, so calling it here
    // would wipe the graph the stream is midway through building, on every
    // repository plot. Clearing belongs to whoever begins a plot, which is
    // `handlePlotData` via `replaceGraphData`.
    try {
      const data = await RepoService.getGithubRepo(url, this.stateController.api.repoReader);
      this.stateController.updateRepoContent(data);
    } catch (error) {
      console.error('Failed to fetch repository:', error);
      throw error;
    }
  }

  /**
   * Lazily expand a stub folder in the current repo tree: one level of the
   * folder at `path` of the repository the tree is of, merged into the tree
   * shown when it answers. Resolves false when the tree it was asked from has
   * gone.
   */
  async expandPath(path: string): Promise<boolean> {
    try {
      return await this.tree.expandPath(path);
    } catch (error) {
      console.error('Failed to expand path:', path, error);
      throw error;
    }
  }

  /**
   * Expand all stub folders in the current repo tree to the given depth.
   * Replaces the entire directory with a fully-expanded version (no file
   * content), unless another repository is shown by the time it answers.
   */
  async expandAll(maxDepth = 3): Promise<boolean> {
    try {
      return await this.tree.expandAll(maxDepth);
    } catch (error) {
      console.error('Failed to expand all folders:', error);
      throw error;
    }
  }

}

/**
 * Upload Actions - handles local file upload operations
 */
export class UploadActions {
  constructor(private stateController: StateController) {}
}

/**
 * Combined actions interface for easy access
 */
export interface AppActions {
  plot: PlotActions;
  repo: RepoActions;
  upload: UploadActions;
}

/**
 * Create all action handlers for the application
 */
export function createActions(stateController: StateController): AppActions {
  return {
    plot: new PlotActions(stateController),
    repo: new RepoActions(stateController),
    upload: new UploadActions(stateController),
  };
}
