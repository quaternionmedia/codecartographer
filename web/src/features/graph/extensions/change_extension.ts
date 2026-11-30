/**
 * What a pull request changes, drawn on the repository's own nodes.
 *
 * An extension on the one canvas: each drawn node the change is joined to
 * carries `data-change` with what kind of mark it is, `data-change-status`
 * with the file's status, and a ring around its shape, which the stylesheet
 * beside this file draws. While any node is marked the canvas carries
 * `data-change-on`, and the stylesheet fades what is not marked. A canvas
 * with no change carries none of it. It adds no renderer.
 *
 * Which node takes which mark is decided in `estate/change.ts`, which is pure
 * and tested under node. This file reads the change, the nodes and the edges
 * it is handed each time it is applied, so a drawing that finishes later is
 * marked by calling `apply` again, and nodes drawn later are marked as they
 * arrive.
 */

import { BaseExtension } from './base';
import type { GraphNode, GraphEdge } from '../services/graph_types';
import { joinChange, NOTHING } from '../../estate/change';
import type { ChangeDocument, ChangeMark, DrawnEdge, JoinedChange } from '../../estate/change';
import './change_extension.css';

export const CHANGE_ATTRIBUTE = 'data-change';
export const CHANGE_ON_ATTRIBUTE = 'data-change-on';
const STATUS_ATTRIBUTE = 'data-change-status';
const SAYS_ATTRIBUTE = 'data-change-says';
const RING_CLASS = 'change-ring';
const SVG = 'http://www.w3.org/2000/svg';

/** How far outside the shape the ring sits, as a share of the shape's radius. */
const RING_CLEARANCE = 1.7;

type Drawn = SVGGElement & { __data__?: GraphNode };

export class ChangeExtension extends BaseExtension<GraphNode, GraphEdge> {
  private observer: MutationObserver | null = null;
  private pending = false;
  private joined: JoinedChange = NOTHING;

  /**
   * @param change The change the canvas is to show, or null; read on every `apply`.
   * @param edges The edges of the graph on the canvas, as far as they are known.
   */
  constructor(
    private readonly change: () => ChangeDocument | null,
    private readonly edges: () => readonly DrawnEdge[],
  ) {
    super('change', 'Change', 'What a pull request changes, on the nodes it changes');
  }

  /** The join the canvas shows now. */
  public shown(): JoinedChange {
    return this.joined;
  }

  public apply(): void {
    const ctx = this.assertContext();
    this.mark();
    if (this.observer) return;
    const group = ctx.graphGroup.node();
    if (!group || typeof MutationObserver === 'undefined') return;
    // Nodes being added or removed. `mark` changes nothing on a node that is
    // already as it should be, so the ring it adds does not set it off again.
    this.observer = new MutationObserver(() => {
      if (this.pending) return;
      this.pending = true;
      requestAnimationFrame(() => {
        this.pending = false;
        if (this.context) this.mark();
      });
    });
    this.observer.observe(group, { childList: true, subtree: true });
  }

  /** Set or clear the mark on every node in the page now. */
  private mark(): void {
    const ctx = this.assertContext();
    const drawn = Array.from(
      ctx.container.querySelectorAll<Drawn>('g.graph-node'),
    ).filter((el) => el.__data__ && typeof el.__data__.id === 'string');
    const change = this.enabled ? this.change() : null;
    this.joined = change
      ? joinChange(change, drawn.map((el) => el.__data__ as GraphNode), this.edges())
      : NOTHING;
    let any = false;
    for (const el of drawn) {
      const mark = this.joined.byNode[(el.__data__ as GraphNode).id];
      if (mark) {
        any = true;
        ChangeExtension.set(el, mark);
        this.ring(el);
      } else if (el.hasAttribute(CHANGE_ATTRIBUTE)) {
        ChangeExtension.clear(el);
      }
    }
    const on = ctx.container.hasAttribute(CHANGE_ON_ATTRIBUTE);
    if (any && !on) ctx.container.setAttribute(CHANGE_ON_ATTRIBUTE, '');
    else if (!any && on) ctx.container.removeAttribute(CHANGE_ON_ATTRIBUTE);
  }

  private static set(el: Element, mark: ChangeMark): void {
    if (el.getAttribute(CHANGE_ATTRIBUTE) !== mark.kind) el.setAttribute(CHANGE_ATTRIBUTE, mark.kind);
    if (el.getAttribute(STATUS_ATTRIBUTE) !== mark.status) el.setAttribute(STATUS_ATTRIBUTE, mark.status);
    if (el.getAttribute(SAYS_ATTRIBUTE) !== mark.says) el.setAttribute(SAYS_ATTRIBUTE, mark.says);
  }

  /** The ring around a node's shape, added once and sized from the shape. */
  private ring(el: Drawn): void {
    if (el.querySelector(`:scope > .${RING_CLASS}`)) return;
    const shape = el.querySelector<SVGGraphicsElement>(':scope > path');
    let radius = 12;
    try {
      const box = shape?.getBBox();
      if (box && box.width > 0) radius = (Math.max(box.width, box.height) / 2) * RING_CLEARANCE;
    } catch {
      // A shape not laid out yet has no box; the default radius stands.
    }
    const ring = document.createElementNS(SVG, 'circle');
    ring.setAttribute('class', RING_CLASS);
    ring.setAttribute('r', String(radius));
    const said = document.createElementNS(SVG, 'title');
    said.textContent = el.getAttribute(SAYS_ATTRIBUTE) ?? '';
    ring.appendChild(said);
    el.appendChild(ring);
  }

  private static clear(el: Element): void {
    el.removeAttribute(CHANGE_ATTRIBUTE);
    el.removeAttribute(STATUS_ATTRIBUTE);
    el.removeAttribute(SAYS_ATTRIBUTE);
    el.querySelector(`:scope > .${RING_CLASS}`)?.remove();
  }

  public destroy(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.context) {
      for (const el of this.context.container.querySelectorAll('g.graph-node')) ChangeExtension.clear(el);
      this.context.container.removeAttribute(CHANGE_ON_ATTRIBUTE);
    }
    this.joined = NOTHING;
    super.destroy();
  }
}
