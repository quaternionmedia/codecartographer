/**
 * TourBox
 *
 * The window's journeys (`journeys.ts`) a stage at a time, in a box over the
 * page: the one place a journey is chosen and stepped. The journeys are
 * listed under who takes them. A stage's number, ‹ and › go to a stage and
 * take the window there; ↻ takes it there again. Under the stage's words is
 * what the window did on the way, or what the stage needs first.
 *
 * The box has no words of its own: a stage's are its entry in `JOURNEYS`.
 * It is dragged by its head and folded to it by a double-click there, and
 * where it stands, whether it is open and the stage it shows are this
 * browser's (`KEPT_KEY`). Closed, its journey is left: the windows stay
 * where they are.
 *
 * It stands above the dock and under the help card, and takes no pointer
 * outside its own box, so the windows under it are pressed as before.
 */

import m from 'mithril';
import type { LayoutContext } from '../layout_context';
import {
  JOURNEYS, byAudience, firstPlace, headShown, nextPlace, placeKey, previousPlace, summaryShown, wordsShown,
} from '../journeys';
import type { Place } from '../journeys';
import './tour_box.css';

interface Attrs {
  ctx: LayoutContext;
}

/** The box's width, and the margin it keeps from the page's edges. */
const WIDE = 360;
const EDGE = 8;

/** Where the box stands: where it was left, or the page's bottom right before it was dragged, held whole inside the page. */
function standing(x: number | null, y: number | null, height: number): { left: number; top: number } {
  const left = Math.min(Math.max(EDGE, x ?? window.innerWidth), Math.max(EDGE, window.innerWidth - WIDE - EDGE * 2));
  const top = Math.min(Math.max(EDGE, y ?? window.innerHeight - height - 48), Math.max(EDGE, window.innerHeight - height - EDGE));
  return { left, top };
}

export const TourBox: m.ClosureComponent<Attrs> = () => {
  let height = 220;

  const drag = (ctx: LayoutContext) => (down: PointerEvent) => {
    const head = down.currentTarget as HTMLElement;
    if ((down.target as Element).closest('button')) return;
    const box = head.parentElement as HTMLElement;
    const dx = down.clientX - box.offsetLeft;
    const dy = down.clientY - box.offsetTop;
    head.setPointerCapture(down.pointerId);
    const move = (at: PointerEvent) => ctx.keepTour({ x: at.clientX - dx, y: at.clientY - dy });
    const up = () => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
  };

  const measure = (vnode: m.VnodeDOM<Attrs>) => {
    // Closed, the box draws nothing and there is nothing to measure.
    const now = (vnode.dom as HTMLElement | undefined)?.offsetHeight ?? 0;
    if (now > 0 && now !== height) {
      height = now;
      m.redraw();
    }
  };

  return {
    oncreate: measure,
    onupdate: measure,

    view: ({ attrs: { ctx } }) => {
      const { kept, taken, busy } = ctx.tour;
      if (!kept.open) return null;
      const here = ctx.tourPlace();
      const go = (place: Place | null) => { if (place) void ctx.tourGo(place); };
      const back = previousPlace(here);
      const next = nextPlace(here);
      const summary = summaryShown(taken);
      const { left, top } = standing(kept.x, kept.y, height);

      return m('section.tour-box', {
        role: 'dialog',
        'aria-label': 'Tour',
        'data-tour-place': placeKey(here),
        class: [kept.folded ? 'tour-box--folded' : '', busy ? 'tour-box--busy' : ''].join(' '),
        style: { left: `${left}px`, top: `${top}px`, width: `${WIDE}px` },
      }, [
        m('header.tour-box__head', {
          title: 'Drag to move; double-click to fold to this bar, or unfold',
          onpointerdown: drag(ctx),
          ondblclick: (e: MouseEvent) => {
            if (!(e.target as Element).closest('button')) ctx.keepTour({ folded: !kept.folded });
          },
        }, [
          m('span.tour-box__title', headShown(here)),
          m('button.tour-box__close', {
            type: 'button',
            'aria-label': 'Close the tour',
            title: 'Close the tour and leave its journey: the windows stay where they are',
            onclick: () => ctx.closeTour(),
          }, '✕'),
        ]),
        kept.folded ? null : m('div.tour-box__body', [
          m('select.tour-box__journeys', {
            'aria-label': 'Journeys',
            value: here.journey.id,
            onchange: (e: Event) => {
              const chosen = JOURNEYS.find((journey) => journey.id === (e.target as HTMLSelectElement).value);
              if (chosen) go(firstPlace(chosen));
            },
          }, byAudience().map(({ audience, journeys }) =>
            m('optgroup', { label: audience.title, 'data-audience': audience.id },
              journeys.map((journey) => m('option', { value: journey.id }, journey.name))))),
          m('ol.tour-box__stages', here.journey.stages.map((stage, at) =>
            m('li', m('button.tour-box__stage', {
              type: 'button',
              'data-stage': stage.id,
              'aria-current': at === here.at ? 'step' : undefined,
              title: wordsShown(stage),
              onclick: () => go({ journey: here.journey, stage, at }),
            }, `${at + 1} ${stage.label}`)))),
          m('p.tour-box__words', [
            m('span.tour-box__said', wordsShown(here.stage)),
            ' ',
            m('button.tour-box__put', {
              type: 'button',
              'aria-label': 'Take the window here',
              title: 'Take the window here again: draws what this stage needs and brings its windows forward',
              disabled: busy,
              onclick: () => go(here),
            }, '↻'),
          ]),
          summary
            ? m('details.tour-box__more', { open: Boolean(taken?.needs) }, [
                m('summary', summary),
                taken && taken.did.length > 0
                  ? m('ul.tour-box__did', taken.did.map((line) => m('li', line)))
                  : null,
                taken?.needs ? m('p.tour-box__needs', taken.needs) : null,
              ])
            : null,
          m('div.tour-box__row', [
            m('button.tour-box__back', {
              type: 'button',
              'aria-label': 'Back',
              title: back ? 'The stage before' : 'This is the journey\'s first stage',
              disabled: !back || busy,
              onclick: () => go(back),
            }, '‹'),
            m('button.tour-box__next', {
              type: 'button',
              'aria-label': 'Next',
              title: next ? 'The next stage' : 'This is the journey\'s last stage',
              disabled: !next || busy,
              onclick: () => go(next),
            }, '›'),
          ]),
        ]),
      ]);
    },
  };
};
