/**
 * One way to a window: the header's Panels menu.
 *
 * The menu lists every registered window and says which are closed, so neither a Restore strip in the header nor a second menu on a
 * Ctrl+right-click is needed to bring one back. A window opened from the menu,
 * or from a panel that loads data for it, lands in the dock and leaves the
 * canvas in view.
 */

import { expect, test } from '@playwright/test';

import { dismissOnboardingModal } from './helpers';

test('a closed window comes back from the Panels menu, and the header offers no other way', async ({ page }) => {
  await page.goto('/');
  await dismissOnboardingModal(page);

  const estate = page.locator('.lm_tab', { hasText: 'Estate' });
  await estate.locator('.lm_close_tab').click();
  await expect(estate).toHaveCount(0);

  // Mutation: draw a Restore button per closed window again -- this fails.
  await expect(page.locator('.gl-app-header button', { hasText: /Restore/ })).toHaveCount(0);

  await page.locator('.gl-app-header__panels-btn').click();
  await page.locator('.gl-panels-menu__item', { hasText: /^Estate$/ }).click();
  await expect(estate).toBeVisible();
});

test('after a window is added, the next click opens the menu', async ({ page }) => {
  await page.goto('/');
  await dismissOnboardingModal(page);
  const add = page.locator('.gl-app-header__panels-btn');
  const menu = page.locator('.gl-panels-menu');

  await add.click();
  await menu.locator('.gl-panels-menu__item', { hasText: /^Cargo$/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.gl-panel--cargo')).toBeVisible();

  // Mutation: drop the disarm from panels_menu.ts's `onremove` -- Cargo's
  // click stopped at the menu and left its outside-click listener on
  // `document`, it fires on this click after the button has opened the menu, and
  // closes it again, and this fails.
  await add.click();
  await expect(menu).toBeVisible();
  // And it opens with the one click alone: still open a moment later.
  await page.waitForTimeout(300);
  await expect(menu).toBeVisible();

  // Escape closes it, and leaves nothing behind for the next one either.
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await add.click();
  await expect(menu).toBeVisible();
});

test('a Ctrl+right-click on the dock opens no menu', async ({ page }) => {
  await page.goto('/');
  await dismissOnboardingModal(page);

  // Mutation: open the add-window menu on a Ctrl+right-click again -- this fails.
  await page.locator('.gl-panel--file-tree').click({ button: 'right', modifiers: ['Control'] });
  await expect(page.locator('.gl-panels-menu')).toHaveCount(0);
});

test('a window added from the Panels menu leaves the canvas in view', async ({ page }) => {
  await page.goto('/');
  await dismissOnboardingModal(page);
  await page.getByRole('button', { name: /Load Demo/i }).first().click();
  const node = page.locator('.graph-node[data-node-id]').first();
  await expect(node).toBeVisible({ timeout: 20_000 });

  await page.locator('.gl-app-header__panels-btn').click();
  await page.locator('.gl-panels-menu__item', { hasText: /^Cargo$/ }).click();
  await expect(page.locator('.gl-panel--cargo')).toBeVisible();
  // Mutation: place it with Golden Layout's default selectors -- with no tab
  // focused that is the Graph panel's own stack, the canvas goes behind the
  // new tab, and this fails.
  await expect(node).toBeVisible();
  // It joins the dock's tabs, not the narrow Files column.
  // Mutation: take the first stack that is not the canvas's -- that is the
  // Files column, and this fails.
  const stack = page.locator('.lm_stack', { has: page.locator('.lm_tab', { hasText: 'Cargo' }) });
  await expect(stack.locator('.lm_tab', { hasText: 'Graph Settings' })).toHaveCount(1);
});

test('a window joins the stack whose tab was clicked last, and never the canvas\'s', async ({ page }) => {
  // Not run with the change that added it: the browser suites bind fixed
  // ports this workstation shares. new-panel-stack.test.mjs holds the choice.
  await page.goto('/');
  await dismissOnboardingModal(page);
  const stackOf = (title: string) =>
    page.locator('.lm_stack', { has: page.locator('.lm_tab', { hasText: title }) });

  // Mutation: ignore the tab clicked -- Cargo lands in the dock's tabs, and
  // this fails.
  await page.locator('.lm_tab', { hasText: /Files$/ }).click();
  await page.locator('.gl-app-header__panels-btn').click();
  await page.locator('.gl-panels-menu__item', { hasText: /^Cargo$/ }).click();
  await expect(stackOf('Cargo').locator('.lm_tab', { hasText: /Files$/ })).toHaveCount(1);

  // Mutation: drop the guard that keeps the canvas's stack out -- Overview
  // lands on the Graph tab's stack, and this fails.
  await page.locator('.lm_tab', { hasText: /◈ Graph$/ }).click();
  await page.locator('.gl-app-header__panels-btn').click();
  await page.locator('.gl-panels-menu__item', { hasText: /^Overview$/ }).click();
  await expect(stackOf('Overview').locator('.lm_tab', { hasText: /◈ Graph$/ })).toHaveCount(0);
});

test('the Panels menu closed with Escape opens again on the next click', async ({ page }) => {
  // Not run with the change that added it: the browser suites bind fixed
  // ports this workstation shares. menu-dismissal.test.mjs holds the order.
  await page.goto('/');
  await dismissOnboardingModal(page);
  const menu = page.locator('.gl-panels-menu');

  await page.locator('.gl-app-header__panels-btn').click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  // Mutation: leave the outside-click listener armed after Escape -- this
  // click opens the menu and closes it at once, and this fails.
  await page.locator('.gl-app-header__panels-btn').click();
  await expect(menu).toBeVisible();
});

test('the Panels menu takes the focus when it opens, and gives it back to the button when it closes', async ({ page }) => {
  // Not run with the change that added it: the browser suites bind fixed
  // ports this workstation shares.
  await page.goto('/');
  await dismissOnboardingModal(page);
  const add = page.locator('.gl-app-header__panels-btn');

  await add.focus();
  await page.keyboard.press('Enter');
  // Mutation: leave the focus on the button -- a keyboard reader Tabs through the
  // dock to reach the list, and this fails.
  await expect(page.locator('.gl-panels-menu__item').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.gl-panels-menu')).toHaveCount(0);
  // Mutation: leave the focus where the menu was -- it falls to the page,
  // and this fails.
  await expect(add).toBeFocused();
});

test('the Panels menu lists windows under whose data they show, each with what it answers', async ({ page }) => {
  // Mutations: list the panels flat in panels_menu.ts -- no heading is drawn;
  // put the sentence inside the button -- its name is no longer the label alone;
  // drop the sentence -- Overview and Show are again told apart by name only.
  await page.goto('/');
  await dismissOnboardingModal(page);
  await page.locator('.gl-app-header__panels-btn').click();
  const menu = page.locator('.gl-panels-menu');

  await expect(menu.locator('.gl-panels-menu__group-title')).toHaveText(['Canvas', 'Code', 'Harness', 'Organisation']);
  await expect(menu.locator('[data-group="Harness"] .gl-panels-menu__group-reads')).toHaveText('read from the harness, live');

  const overview = menu.locator('[data-panel="overview-panel"]');
  await expect(overview.locator('.gl-panels-menu__item')).toHaveText('Overview');
  await expect(overview.locator('.gl-panels-menu__answers')).toContainText('dossier');
  await expect(menu.locator('[data-panel="show-panel"] .gl-panels-menu__answers')).toContainText('corpus');
  await expect(overview.getByRole('menuitem', { name: 'Overview', exact: true }))
    .toHaveAccessibleDescription(/^closed .*as dossier last synced it/);

  // The Harness group's windows sit between the Harness heading and the next one.
  const order = await menu.locator('.gl-panels-menu__group-title, .gl-panels-menu__item').allTextContents();
  const from = order.indexOf('Harness');
  expect(order.slice(from, order.indexOf('Organisation'))).toEqual(['Harness', 'Topology', 'Harness', 'Voice', 'Interactions', 'Threads', 'Coverage', 'Designer', 'Compose']);

  await overview.locator('.gl-panels-menu__item').click();
  await expect(page.locator('.gl-panel--overview')).toBeVisible();
});

test('the Panels menu says which windows are closed, and choosing an open one brings it forward', async ({ page }) => {
  // Mutations: list only what is closed -- Files is not there to choose; add a
  // window whether or not it is open -- there are two Files tabs.
  await page.goto('/');
  await dismissOnboardingModal(page);
  await page.locator('.gl-app-header__panels-btn').click();
  const row = (id: string) => page.locator(`.gl-panels-menu [data-panel="${id}"]`);
  await expect(row('estate-panel').locator('.gl-panels-menu__state')).toHaveText('');
  await expect(row('cargo-panel').locator('.gl-panels-menu__state')).toHaveText('closed');
  await row('estate-panel').locator('.gl-panels-menu__item').click();
  const estate = page.locator('.lm_tab', { hasText: 'Estate' });
  await expect(estate).toHaveCount(1);
  await expect(estate).toHaveClass(/lm_active/);
});

test('the Panels menu is walked with the arrows, Home and End', async ({ page }) => {
  // Mutation: drop the menu's keydown -- the focus stays on the first item.
  await page.goto('/');
  await dismissOnboardingModal(page);
  await page.locator('.gl-app-header__panels-btn').focus();
  await page.keyboard.press('Enter');
  const items = page.locator('.gl-panels-menu__item');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(items.last()).toBeFocused();
  await expect(items.last()).toHaveText('Reset layout');
  await page.keyboard.press('ArrowDown');
  await expect(items.first()).toBeFocused();
});
