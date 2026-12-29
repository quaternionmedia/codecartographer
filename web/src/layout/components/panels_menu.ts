/**
 * PanelsMenu
 *
 * The dropdown under the header's Panels button. Lists every registered panel
 * under a heading for whose data it shows (`panel_groups.ts`), with the
 * sentence its definition gives for what it answers, and says which are
 * closed. Choosing one brings it forward, or opens it where it was closed,
 * and moves the step to the one that owns it (`steps.ts`); there is never a
 * second copy. *Reset layout* is the arrangement the window first opened with.
 *
 * The arrows, Home and End move between items; Tab leaves the menu. Closes on
 * outside click, on Escape, or after an action is taken.
 */

import m from 'mithril';
import type { LayoutContext } from '../layout_context';
import { closeOnOutsideClickOrEscape } from './menu_dismissal';
import { grouped } from '../panel_groups';
import { PanelRegistry } from '../panel_registry';

interface Attrs {
  ctx: LayoutContext;
  /** From the window's right edge to the menu's. */
  right: number;
  y: number;
  onClose: () => void;
  /** The Panels button, which the focus goes back to. */
  opener: HTMLElement | null;
}

interface MenuState {
  /** Removes the outside-click and Escape listeners (`menu_dismissal.ts`). */
  disarm: () => void;
}

/** Move between the menu's items, or leave it. */
function onMenuKey(event: KeyboardEvent, onClose: () => void): void {
  const menu = event.currentTarget as HTMLElement;
  const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next: HTMLElement | undefined = {
    ArrowDown: items[(at + 1) % items.length],
    ArrowUp: items[(at - 1 + items.length) % items.length],
    Home: items[0],
    End: items[items.length - 1],
  }[event.key];
  if (next) {
    event.preventDefault();
    next.focus();
  } else if (event.key === 'Tab') {
    onClose();
  }
}

export const PanelsMenu: m.Component<Attrs, MenuState> = {
  oncreate: (vnode) => {
    // The outside click is armed a tick later, so the click that opened the
    // menu does not close it; Escape is heard at once (menu_dismissal.ts).
    vnode.state.disarm = closeOnOutsideClickOrEscape(
      document,
      vnode.attrs.onClose,
      (fn) => { setTimeout(fn, 0); },
    );
    // The focus goes into the menu, which is drawn last in the page: left
    // on the button, a keyboard reader would Tab through the whole dock first.
    (vnode.dom as HTMLElement).querySelector<HTMLElement>('button')?.focus();
  },

  // However the menu closed -- a click outside, Escape, one of its items, or
  // the button again -- nothing it listened with outlives it.
  onremove: (vnode) => {
    vnode.state.disarm();
    // Still in the DOM here. Focus inside the menu goes back to the button;
    // focus a click outside put elsewhere stays where the reader put it.
    if ((vnode.dom as HTMLElement).contains(document.activeElement)) vnode.attrs.opener?.focus();
  },

  view: ({ attrs }) => {
    const { ctx, right, y, onClose } = attrs;
    const open = new Set(ctx.openPanelIds());

    return m('div.gl-panels-menu', {
      id: 'gl-panels-menu',
      role: 'menu',
      'aria-label': 'Panels',
      style: { right: `${right}px`, top: `${y}px`, maxHeight: `calc(100vh - ${y + 12}px)` },
      onclick: (e: Event) => e.stopPropagation(), // don't let our own clicks bubble to the outside-click closer
      onkeydown: (e: KeyboardEvent) => onMenuKey(e, onClose),
    }, [
      grouped(PanelRegistry.all()).map((entry) => [
        m('div.gl-panels-menu__group', { 'data-group': entry.heading.title }, [
          m('span.gl-panels-menu__group-title', entry.heading.title),
          m('span.gl-panels-menu__group-reads', `read from ${entry.heading.reads}`),
        ]),
        entry.panels.map((def) =>
          m('div.gl-panels-menu__entry', { 'data-panel': def.id, 'data-open': String(open.has(def.id)) }, [
            m('div.gl-panels-menu__row', [
              // The label alone is the button's name; whether it is closed and
              // the sentence are its description.
              m('button.gl-panels-menu__item', {
                role: 'menuitem',
                'aria-describedby': `gl-state-${def.id} gl-add-${def.id}`,
                onclick: () => { ctx.chooseWindow(def.id); onClose(); },
              }, def.menuLabel),
              m('span.gl-panels-menu__state', { id: `gl-state-${def.id}` }, open.has(def.id) ? '' : 'closed'),
            ]),
            m('p.gl-panels-menu__answers', { id: `gl-add-${def.id}` }, def.answers),
          ])),
      ]),

      m('div.gl-panels-menu__divider', { role: 'separator' }),
      m('button.gl-panels-menu__item', {
        role: 'menuitem',
        onclick: () => { ctx.resetLayoutToBuiltinDefault(); onClose(); },
      }, 'Reset layout'),
    ]);
  },
};
