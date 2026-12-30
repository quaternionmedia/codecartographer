/**
 * The dock by keyboard, and what each part of it says it is.
 *
 * Golden Layout draws a tab as a bare element: no role, no name, no tab stop,
 * no key. Every QM window with more than one panel gives its tabs the same
 * keys: the arrows, Home and End move along a stack's tabs, Enter or Space
 * brings the focused one forward, and Delete closes it. The ✕ is the mouse's
 * way to close, so it is not a second stop, nor part of the tab's name.
 *
 * `followDockKeys` listens on the dock's host and returns what stops it.
 */

import type { ComponentItem, ContentItem, LayoutManager, Stack } from 'golden-layout';

/** Every window in the layout, in the order it is laid out. */
function windowsIn(item: ContentItem | undefined): ComponentItem[] {
  if (!item) return [];
  if (item.isComponent) return [item as unknown as ComponentItem];
  return item.contentItems.flatMap(windowsIn);
}

const stackOf = (item: ComponentItem): Stack | null =>
  item.parent?.isStack ? (item.parent as unknown as Stack) : null;

const tabOf = (item: ComponentItem): HTMLElement | null => item.tab?.element ?? null;

export interface DockKeys {
  /** Bring a window forward as the reader's own choice, as its tab's click does. */
  choose(item: ComponentItem): void;
  /** Where the focus goes when the tab that held it has closed. */
  afterClose(): void;
}

export function followDockKeys(host: HTMLElement, layout: LayoutManager, keys: DockKeys): () => void {
  let queued = false;

  const name = (): void => {
    queued = false;
    if (!layout.rootItem) return;
    windowsIn(layout.rootItem).forEach((item, index) => {
      const tab = tabOf(item);
      const stack = stackOf(item);
      if (!tab || !stack) return;
      const front = stack.getActiveComponentItem() === item;
      const id = `dock-${index}`;
      tab.id = `${id}-tab`;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-label', item.title);
      tab.setAttribute('aria-selected', String(front));
      tab.setAttribute('aria-controls', `${id}-body`);
      if (item.isClosable) tab.setAttribute('aria-keyshortcuts', 'Delete');
      tab.tabIndex = front ? 0 : -1;
      tab.parentElement?.setAttribute('role', 'tablist');
      tab.parentElement?.setAttribute('aria-label', 'Windows');
      tab.querySelector('.lm_close_tab')?.setAttribute('aria-hidden', 'true');
      const body = item.container.element;
      body.id = `${id}-body`;
      body.setAttribute('role', 'tabpanel');
      body.setAttribute('aria-labelledby', tab.id);
    });
    // Golden Layout's own controls; a real button among them is left as it is.
    host.querySelectorAll<HTMLElement>('.lm_controls > :not(button)').forEach((control) => {
      control.setAttribute('role', 'button');
      control.setAttribute('aria-label', control.title || 'More tabs');
      control.tabIndex = 0;
    });
  };
  const queue = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(name);
  };

  const onKeydown = (event: KeyboardEvent): void => {
    const target = event.target as Element | null;
    const press = event.key === 'Enter' || event.key === ' ';
    const tab = target?.closest<HTMLElement>('.lm_tab') ?? null;
    if (!tab) {
      const control = target?.closest<HTMLElement>('.lm_controls > [role="button"]');
      if (!press || !control) return;
      event.preventDefault();
      event.stopPropagation();
      control.click();
      return;
    }
    const item = windowsIn(layout.rootItem).find((candidate) => tabOf(candidate) === tab);
    if (!item) return;
    const tabs = [...(tab.parentElement?.querySelectorAll<HTMLElement>('.lm_tab') ?? [])];
    const at = tabs.indexOf(tab);
    const next: HTMLElement | undefined = {
      ArrowRight: tabs[(at + 1) % tabs.length],
      ArrowDown: tabs[(at + 1) % tabs.length],
      ArrowLeft: tabs[(at - 1 + tabs.length) % tabs.length],
      ArrowUp: tabs[(at - 1 + tabs.length) % tabs.length],
      Home: tabs[0],
      End: tabs[tabs.length - 1],
    }[event.key];
    if (press) {
      keys.choose(item);
      // Golden Layout puts a stack's tabs back in their strip when one is
      // chosen, and an element put back loses the focus.
      tab.focus();
    } else if (next) {
      next.focus();
    } else if (event.key === 'Delete' && item.isClosable) {
      item.close();
      keys.afterClose();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  layout.on('stateChanged', queue);
  layout.on('activeContentItemChanged', queue);
  layout.on('tabCreated', queue);
  host.addEventListener('keydown', onKeydown);
  return () => host.removeEventListener('keydown', onKeydown);
}
