/**
 * The estate's seams, read through this window's API.
 *
 * Thin for the reason `TopologyService` is thin: every estate route answers in
 * `GraphData` shape or in a small document, so a view reaches `handlePlotData`
 * like any other plot and inherits the canvas, the extensions and the radial
 * menu. What lives here is the URL, the envelope's four outcomes (through
 * `seam_client`), and the TypeScript shape of each document — nothing that
 * knows what a capability or an overview *is*.
 */

import { RequestHandler } from '../../services/request_handler';
import { answerOutcome, type AnswerOutcome } from './answer';
import { instructOutcome, standingOf, type InstructOutcome, type InstructStanding } from './instruct';
import { saveOutcome, type SaveOutcome } from './compose';
import { listQuery, threadQuery, type Chosen } from './threads';
import { query, read, type Getter, type SeamOutcome } from './seam_client';

const get: Getter = (url) => RequestHandler.getRequest(url);

/** One row of `/estate/seams`. */
export interface SeamRow {
  name: string;
  role: string;
  ok: boolean;
  where: string;
  schema: number | null;
  detail: string;
  problem: string;
  remedy: string;
  routes: string[];
  /** The panel that draws it, by registry id, or empty when nothing does. */
  panel: string;
}

export interface SeamsDocument {
  seams: SeamRow[];
  live: number;
  caveat: string;
}

/** One declaration of `/capabilities/data`. */
export interface CapabilityRow {
  id: string;
  title: string;
  repo: string;
  phase: string;
  stated_by: string;
  stated_on: string;
  what: string;
  cannot_see: string;
  evidence: Record<string, string>;
}

export interface CapabilitiesDocument {
  source: string;
  rungs: string[];
  capabilities: CapabilityRow[];
  unmeasured: number;
  caveat: string;
}

/** `/overview/data`: dossier's sections, as the terminal prints them. */
export interface OverviewDocument {
  source: string;
  scope: string;
  generated_from: string;
  /** The producer's own stamp, when the seam carries one. */
  generated_at: string;
  /** When the seam file was written -- a fact about the file, not the reading. */
  written_at: string;
  masthead: Array<Record<string, unknown>>;
  sections: Array<{ title?: string; rows?: unknown[]; [key: string]: unknown }>;
  caveat: string;
}

export interface DrawRequest {
  layout?: string;
  paletteId?: string;
  /** Overview only: a seam path other than the default. */
  seam?: string;
  /** Harness interactions only: `rows` for the reading alone, `all` for every node. */
  detail?: string;
}

export class EstateService {
  /** Every seam, probed once by the server. */
  public static seams(estateUrl: string): Promise<SeamOutcome> {
    return read(get, `${estateUrl}/seams`);
  }

  /** Where joe's Voice window is, for the frame that shows it. */
  public static voice(estateUrl: string): Promise<SeamOutcome> {
    return read(get, `${estateUrl}/voice`);
  }

  /** What the harness is running and asking, read by the server. */
  public static harnessData(harnessUrl: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/data`);
  }

  /** Whether this window relays an instruction for this reader. */
  public static async instructStanding(harnessUrl: string): Promise<InstructStanding> {
    return standingOf(await RequestHandler.getRequest(`${harnessUrl}/instructions`).catch(() => null));
  }

  /** One instruction a person typed, relayed to the harness by the server. Sent once. */
  public static async instruct(harnessUrl: string, text: string, project: string): Promise<InstructOutcome> {
    const url = `${harnessUrl}/instructions`;
    const body: Record<string, unknown> = project.trim() ? { text, project } : { text };
    return instructOutcome(await RequestHandler.postRequest(url, body).catch(() => null), url);
  }

  /** Whether this window relays an answer to a held question for this reader. */
  public static async answerStanding(harnessUrl: string): Promise<InstructStanding> {
    return standingOf(await RequestHandler.getRequest(`${harnessUrl}/answers`).catch(() => null));
  }

  /** One answer to a question the harness holds, relayed by the server under a name. Sent once. */
  public static async answer(harnessUrl: string, id: string, response: string, by: string): Promise<AnswerOutcome> {
    const url = `${harnessUrl}/answers`;
    const body = { request_id: id, response, answered_by: by };
    return answerOutcome(await RequestHandler.postRequest(url, body).catch(() => null), url);
  }

  /** The tools the harness offers and what each takes. */
  public static tools(harnessUrl: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/tools`);
  }

  /** The conversations the harness's archive lists, narrowed by a source and a text. */
  public static threads(harnessUrl: string, source = '', titled = ''): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/threads${listQuery(source, titled)}`);
  }

  /** The harness's routes, each with what this window uses of it. */
  public static coverage(harnessUrl: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/coverage`);
  }

  /** Those routes as a graph, laid out by the server. */
  public static coverageGraph(harnessUrl: string, layout?: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/coverage/gjgf${layout ? `?layout=${encodeURIComponent(layout)}` : ''}`);
  }

  /** Each other surface of the estate with the harness's routes it calls. */
  public static surfaces(harnessUrl: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/surfaces`);
  }

  /** Those surfaces and routes as a graph, laid out by the server. */
  public static surfacesGraph(harnessUrl: string, layout?: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/surfaces/gjgf${layout ? `?layout=${encodeURIComponent(layout)}` : ''}`);
  }

  /** What the pull request at an address is and changes, read from its host by the server. */
  public static change(harnessUrl: string, address: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/change?address=${encodeURIComponent(address)}`);
  }

  /** The questions the harness holds, counted, with the mark of the list. */
  public static queue(harnessUrl: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/queue`);
  }

  /** Those questions as a graph, laid out by the server. */
  public static queueGraph(harnessUrl: string, layout?: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/queue/gjgf${layout ? `?layout=${encodeURIComponent(layout)}` : ''}`);
  }

  /** One conversation's counts and newest turns. */
  public static thread(harnessUrl: string, chosen: Chosen): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/thread${threadQuery(chosen)}`);
  }

  /** What the harness says one conversation settled. */
  public static settled(harnessUrl: string, chosen: Chosen): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/thread/deltas${threadQuery(chosen)}`);
  }

  /** One conversation's turns as a graph, laid out by the server. */
  public static threadGraph(harnessUrl: string, chosen: Chosen, layout?: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/thread/gjgf${threadQuery(chosen, layout)}`);
  }

  /** Who did what at the harness, through which way in, read by the server. */
  public static harnessInteractions(harnessUrl: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/interactions`);
  }

  /** The machines the orchestrator's log names, read by the server. */
  public static harnessMachines(harnessUrl: string): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/machines`);
  }

  /** The harness's interactions as a graph, laid out by the server. */
  public static harnessGraph(harnessUrl: string, request: DrawRequest = {}): Promise<SeamOutcome> {
    return read(get, `${harnessUrl}/gjgf${query({
      layout: request.layout, palette_id: request.paletteId, detail: request.detail,
    })}`);
  }

  /** Every shape the harness declares and whether it could run, read by the server. */
  public static designerData(designerUrl: string): Promise<SeamOutcome> {
    return read(get, `${designerUrl}/data`);
  }

  /** The shapes against the needs they state, laid out by the server. */
  public static designerGraph(designerUrl: string, request: DrawRequest = {}): Promise<SeamOutcome> {
    return read(get, `${designerUrl}/gjgf${query({ layout: request.layout, palette_id: request.paletteId })}`);
  }

  /** The designs and components the harness holds for one project, read by the server. */
  public static composeDesigns(designerUrl: string, project = ''): Promise<SeamOutcome> {
    return read(get, `${designerUrl}/designs${query({ project: project.trim() })}`);
  }

  /** The harness's schema of one kind's configuration. */
  public static designSchema(designerUrl: string, kind: string): Promise<SeamOutcome> {
    return read(get, `${designerUrl}/schema/${encodeURIComponent(kind)}`);
  }

  /** One design a person composed, relayed to the harness by the server. Sent once. */
  public static async saveDesign(designerUrl: string, design: Record<string, unknown>): Promise<SaveOutcome> {
    const url = `${designerUrl}/designs`;
    return saveOutcome(await RequestHandler.postRequest(url, design).catch(() => null), url);
  }

  /** Saved designs joined to what each references, with the draft when the query names one. */
  public static compositionGraph(designerUrl: string, asked: string): Promise<SeamOutcome> {
    return read(get, `${designerUrl}/composition/gjgf${asked}`);
  }

  public static capabilitiesData(capabilitiesUrl: string): Promise<SeamOutcome> {
    return read(get, `${capabilitiesUrl}/data`);
  }

  public static capabilitiesGraph(capabilitiesUrl: string, request: DrawRequest = {}): Promise<SeamOutcome> {
    return read(get, `${capabilitiesUrl}/gjgf${query({ layout: request.layout, palette_id: request.paletteId })}`);
  }

  public static overviewData(overviewUrl: string, seam?: string): Promise<SeamOutcome> {
    return read(get, `${overviewUrl}/data${query({ seam })}`);
  }

  public static overviewGraph(overviewUrl: string, request: DrawRequest = {}): Promise<SeamOutcome> {
    return read(get, `${overviewUrl}/gjgf${query({ layout: request.layout, palette_id: request.paletteId, seam: request.seam })}`);
  }
}
