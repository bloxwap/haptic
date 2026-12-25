import { expect, test, type Locator } from '@playwright/test';

declare global {
  interface Window { imperativeRequests: unknown[] }
}

const SUBPIXEL_EPSILON = 0.05;

async function waitForAnimations(locator: Locator) {
  await locator.evaluateAll(async elements => {
    const visited = new Set<Element>();
    const animations: Animation[] = [];
    for (const element of elements) {
      for (let node: Element | null = element; node && !visited.has(node); node = node.parentElement) {
        visited.add(node);
        for (const animation of node.getAnimations()) {
          if (animation.playState === 'running' && animation.effect?.getComputedTiming().iterations !== Infinity) {
            animations.push(animation);
          }
        }
      }
    }
    await Promise.allSettled(animations.map(animation => animation.finished));
  });
}

async function expectMinimumTargets(locator: Locator, minimum: number) {
  await waitForAnimations(locator);
  await expect.poll(async () => {
    await waitForAnimations(locator);
    return locator.evaluateAll((elements, { min, eps }) => elements.flatMap(element => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) return [];
      if (rect.width + eps >= min && rect.height + eps >= min) return [];
      const name = element.getAttribute('aria-label') || element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 50) || element.tagName;
      return [`${name}: ${rect.width.toFixed(2)}×${rect.height.toFixed(2)}`];
    }), { min: minimum, eps: SUBPIXEL_EPSILON });
  }).toEqual([]);
}

test('the intensity control changes the custom pattern while presets retain their strengths', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    window.imperativeRequests = [];
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (pattern: unknown) => { window.imperativeRequests.push(pattern); return true; } });
  });
  await page.goto(baseURL!);
  const custom = page.getByRole('button', { name: /custom/i });
  const preset = page.getByRole('button', { name: /selection/i });
  const slider = page.getByRole('slider', { name: 'Custom pattern intensity' });
  await custom.click();
  const customBefore = await page.evaluate(() => window.imperativeRequests.at(-1));
  await preset.click();
  const presetBefore = await page.evaluate(() => window.imperativeRequests.at(-1));
  await slider.focus();
  await page.keyboard.press('End');
  await expect(slider).toHaveValue('1');
  await custom.click();
  expect(await page.evaluate(() => window.imperativeRequests.at(-1))).toEqual([30, 60, 30]);
  expect(await page.evaluate(() => window.imperativeRequests.at(-1))).not.toEqual(customBefore);
  await preset.click();
  expect(await page.evaluate(() => window.imperativeRequests.at(-1))).toEqual(presetBefore);
});

test('imperative requests report browser acceptance for sync, awaited and timer calls', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    const requests: unknown[] = [];
    Object.defineProperty(window, 'imperativeRequests', { value: requests });
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (pattern: unknown) => { requests.push(pattern); return true; } });
  });
  await page.goto(new URL('docs/examples/', baseURL!).href);
  const demo = page.getByRole('region', { name: 'Imperative feedback examples' });
  let requests = 0;
  for (const name of ['Request now', 'Request after await', 'Request from timer']) {
    await demo.getByRole('button', { name, exact: true }).click();
    requests++;
    await expect.poll(() => page.evaluate(() => window.imperativeRequests.length)).toBe(requests);
    await expect(demo.getByRole('status')).toHaveText('Available: true · Request accepted: true · Route: browser-vibration');
  }
  await page.evaluate(() => { Object.defineProperty(navigator, 'vibrate', { value: () => false }); });
  await demo.getByRole('button', { name: 'Request now', exact: true }).click();
  await expect(demo.getByRole('status')).toContainText('Request accepted: false · Route: none · vibration-rejected');
});

test('imperative iOS requests remain unavailable and add no native controls', async ({ page, baseURL }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      vibrate: { configurable: true, value: undefined },
      platform: { configurable: true, value: 'iPhone' },
      userAgent: { configurable: true, value: 'AppleWebKit' },
    });
  });
  await page.goto(new URL('docs/examples/', baseURL!).href);
  const demo = page.getByRole('region', { name: 'Imperative feedback examples' });
  await expect(demo.getByRole('button', { name: 'Request now', exact: true })).toBeEnabled();
  await page.clock.pauseAt(new Date('2026-01-01T00:10:00Z'));
  const nativeControls = await page.locator('input[switch]').count();
  const status = demo.getByRole('status');
  await expect(status).toHaveText('No request yet.');

  await demo.getByRole('button', { name: 'Request now', exact: true }).click();
  await expect(status).toContainText('Request accepted: false · Route: none');

  // Switch status to the waiting state while virtual time is paused so 'Request after await' must perform its own DOM update.
  await demo.getByRole('button', { name: 'Request from timer', exact: true }).click();
  await expect(status).toHaveText('Waiting for timer.');

  await demo.getByRole('button', { name: 'Request after await', exact: true }).click();
  await expect(status).toContainText('Request accepted: false · Route: none');

  await demo.getByRole('button', { name: 'Request from timer', exact: true }).click();
  await expect(status).toHaveText('Waiting for timer.');
  await page.clock.runFor(1000);
  await expect(status).toContainText('Request accepted: false · Route: none');

  await expect(demo.locator('input, label, [aria-hidden]')).toHaveCount(0);
  await expect(page.locator('input[switch]')).toHaveCount(nativeControls);
});

for (const example of [
  { name: 'preset board', path: '', target: /selection/i, setting: 'Feedback enabled', status: '.status' },
  { name: 'interaction examples', path: 'docs/examples/', target: 'Count action', setting: 'Enable feedback', status: '#interaction-result' },
]) test(`${example.name} controls wait for their handlers while scripts load`, async ({ page, baseURL }) => {
  let releaseScripts!: () => void;
  const scripts = new Promise<void>(resolve => { releaseScripts = resolve; });
  await page.route('**/*.js', async route => { await scripts; await route.continue(); });
  try {
    await page.goto(new URL(example.path, baseURL!).href, { waitUntil: 'commit' });
    const target = page.getByRole('button', { name: example.target });
    await expect(target).toBeVisible();
    await expect(target).toBeDisabled();
    await expect(page.getByLabel(example.setting, { exact: true })).toBeDisabled();
    if (example.path) await expect(page.getByRole('button', { name: 'Submit form' })).toBeDisabled();
    releaseScripts();
    await target.click();
    await expect(page.locator(example.status)).toContainText('Actions: 1');
    if (example.path) {
      await page.getByRole('button', { name: 'Submit form' }).click();
      await expect(page.locator(example.status)).toContainText('Form submissions: 1');
    }
  } finally {
    releaseScripts();
  }
});

test('home demo, docs, static search, deep links, and responsive layout', async ({ page, baseURL }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(baseURL!);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('physical response');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: /selection/i }).click();
  await expect(page.locator('.status')).toContainText('Actions: 1');
  await page.getByLabel('Feedback enabled').uncheck();
  await page.getByRole('button', { name: /heavy/i }).click();
  await expect(page.locator('.status')).toContainText('Actions: 2');
  if (page.viewportSize()!.width > 600) {
    await page.getByRole('button', { name: /search/i }).first().click();
    await page.getByRole('combobox').fill('intensity');
    await expect(page.getByRole('dialog')).toContainText('API');
    await page.keyboard.press('Escape');
  }
  await page.getByRole('link', { name: /read the docs/i }).click();
  if (page.viewportSize()!.width <= 600) await page.getByRole('button', { name: 'Open Sidebar', exact: true }).first().click();
  await page.getByRole('link', { name: 'API', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'API', exact: true, level: 1 })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('triggerOptions');
  if (page.viewportSize()!.width <= 600) await page.getByRole('button', { name: 'Open Sidebar', exact: true }).first().click();
  await page.getByRole('link', { name: 'Interaction examples', exact: true }).first().click();
  const input = page.getByLabel('Form value');
  const inputColors = await input.evaluate(element => {
    const probe = document.createElement('div');
    probe.style.color = 'var(--hig-faint)';
    element.parentElement!.appendChild(probe);
    const border = getComputedStyle(element).borderTopColor;
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return { border, expected };
  });
  expect(inputColors.border).toBe(inputColors.expected);
  await page.getByRole('button', { name: 'Count action' }).click();
  await expect(page.locator('#interaction-result')).toContainText('Actions: 1');
  await page.getByRole('button', { name: 'Submit form' }).click();
  await expect(page.locator('#interaction-result')).toContainText('Form submissions: 1');
  await page.getByLabel('Form value').fill('changed');
  await page.getByRole('button', { name: 'Reset form' }).click();
  await expect(page.getByLabel('Form value')).toHaveValue('original');
  const opener = page.getByRole('button', { name: 'Open drawer example' });
  await expect(opener).toHaveAttribute('aria-haspopup', 'dialog');
  await opener.click();
  const drawer = page.getByRole('dialog', { name: 'Haptic inside a Vaul drawer' });
  await expect(drawer).toBeVisible();
  const drawerAction = drawer.getByRole('button', { name: 'Drawer action', exact: true });
  await expect(drawerAction).toBeFocused();
  const drawerStatus = drawer.getByRole('status');
  await expect(drawerStatus).toBeVisible();
  await expect(drawerStatus).toHaveText('Actions: 1');
  await drawerAction.click();
  await expect(drawerStatus).toHaveText('Actions: 2');
  await drawer.getByRole('button', { name: 'Close drawer', exact: true }).click();
  await expect(opener).toBeFocused();
  await expect(page.locator('#interaction-result')).toContainText('Actions: 2');
  expect(errors).toEqual([]);
  const index = await page.request.get(new URL('search.json', baseURL!).href);
  expect(index.ok()).toBe(true); expect(await index.text()).toContain('intensity');
});

test('HIG palette and reduced motion retain the haptic action', async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    window.imperativeRequests = [];
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (pattern: unknown) => { window.imperativeRequests.push(pattern); return true; } });
  });
  await page.goto(baseURL!);
  const target = page.getByRole('button', { name: /selection/i });
  expect(await target.evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
  // HIG text role from @bloxwap/hig/tokens/css: sRGB fallback, or its oklch value where supported.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--hig-text').trim())).toMatch(/^(#fafafa|oklch\((0\.985|98\.5%) 0 0\))$/);
  await expect(page.getByLabel('Feedback enabled', { exact: true })).toBeChecked();
  await target.click();
  await expect(page.locator('.status')).toContainText('Actions: 1');
  expect(await page.evaluate(() => window.imperativeRequests.length)).toBe(1);
  await page.goto(new URL('docs/hig/', baseURL!).href);
  await expect(page.getByRole('heading', { level: 1, name: 'HIG integration' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Physical iPhone/Android');
});

test('home and docs expose one main landmark and a keyboard skip link', async ({ page, baseURL, browserName }) => {
  await page.goto(baseURL!);
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveAttribute('id', 'main-content');
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  const skip = page.getByRole('link', { name: 'Skip to content', exact: true });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();

  await page.goto(new URL('docs/', baseURL!).href);
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.locator('#nd-page')).toHaveCount(1);
  await expect(page.getByRole('main').locator('#main-content')).toHaveCount(1);
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
});

test('HIG install tabs: keyboard navigation, copy action and status', async ({ page, baseURL }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.addInitScript(() => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (value: string) => { copied = value; return Promise.resolve(); },
        readText: () => Promise.resolve(copied),
      },
    });
  });
  await page.goto(baseURL!);
  const tabs = page.getByRole('tablist', { name: 'Package manager' });
  const bun = tabs.getByRole('tab', { name: 'bun', exact: true });
  await expect(bun).toBeEnabled();
  await expect(bun).toHaveAttribute('aria-selected', 'true');
  await bun.focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab', { name: 'npm', exact: true })).toBeFocused();
  await expect(page.getByRole('tabpanel')).toContainText('npm install @bloxwap/haptic');
  await page.keyboard.press('End');
  await expect(tabs.getByRole('tab', { name: 'yarn' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(tabs.getByRole('tab', { name: 'bun' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(tabs.getByRole('tab', { name: 'yarn' })).toBeFocused();
  const panel = page.getByRole('tabpanel');
  await expect(panel).toContainText('yarn add @bloxwap/haptic');
  await page.clock.pauseAt(new Date('2026-01-01T00:10:00Z'));
  await panel.getByRole('button', { name: 'Copy install command' }).click();
  const status = page.locator('.package-install [role="status"]');
  await expect(status).toHaveText('Command copied to clipboard.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('yarn add @bloxwap/haptic');
  await page.clock.runFor(2000);
  await expect(status).toHaveText('');
});

test('clipboard failure focuses and selects the install command for keyboard copying', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
  });
  await page.goto(baseURL!);
  const panel = page.getByRole('tabpanel');
  await panel.getByRole('button', { name: 'Copy install command' }).click();
  const command = panel.locator('code');
  await expect(command).toBeFocused();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('bun add @bloxwap/haptic');
  await expect(page.locator('.package-install [role="status"]')).toHaveText('Could not copy automatically. The command is selected; use your keyboard copy shortcut.');
});

test('keyboard search and navigation reach a deep-linked docs page', async ({ page, baseURL, isMobile }) => {
  await page.goto(new URL('docs/', baseURL!).href);
  if (isMobile) await page.getByRole('button', { name: /search/i }).first().click();
  else await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.getByRole('combobox').fill('Vaul drawer');
  await expect(dialog).toContainText('Interaction examples');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/haptic\/docs\/examples\/(#.*)?$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Interaction examples' })).toBeVisible();
  const count = page.getByRole('button', { name: 'Count action' });
  await expect(count).toBeEnabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Flush Radix FocusScope's unmount macrotask before focusing the target.
  await page.evaluate(() => new Promise<void>(resolve => setTimeout(() => requestAnimationFrame(() => resolve()), 0)));
  await count.focus();
  await expect(count).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#interaction-result')).toContainText('Actions: 1');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Focus original button' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Count action' })).toBeFocused();
});

test('search exposes a 2px focus indicator and textual loading status', async ({ page, baseURL }) => {
  let releaseSearch = () => {};
  const pendingSearch = new Promise<void>(resolve => { releaseSearch = resolve; });
  await page.route('**/search.json', async route => { await pendingSearch; await route.continue(); });
  try {
    await page.goto(new URL('docs/', baseURL!).href);
    await page.getByRole('button', { name: /search/i }).first().click();
    const input = page.getByRole('combobox');
    await expect(input).toBeFocused();
    await expect(page.locator('.search-header')).toHaveCSS('box-shadow', /2px/);
    await input.fill('intensity');
    await expect(page.locator('.search-status')).toHaveText('Searching…');
    releaseSearch();
    await expect(page.getByRole('option').first()).toBeVisible();
    await expect(page.locator('.search-status')).toHaveText('');
  } finally {
    releaseSearch();
  }
});

test('docs callouts and code controls use HIG presentation', async ({ page, baseURL, isMobile }) => {
  await page.goto(new URL('docs/platforms/', baseURL!).href);
  const callout = page.locator('.docs-callout [data-severity="warning"]');
  await expect(callout).toContainText('Not hardware-certified');
  await expect(callout).toContainText('cannot establish tactile output');
  // The published HIG warning uses a 2px severity stroke and glow on every edge.
  await expect(callout).toHaveCSS('border-width', '2px');
  expect(await callout.evaluate(el => getComputedStyle(el).boxShadow)).not.toBe('none');
  await page.goto(baseURL!);
  const action = page.getByRole('link', { name: /try the haptic board/i });
  // HIG buttons are 44px by default (hig#80); touch keeps the comfortable 48px target role.
  expect(await action.evaluate((el, min) => el.classList.contains('hig-button') && parseFloat(getComputedStyle(el).minHeight) >= min, isMobile ? 48 : 44)).toBe(true);
  // HIG control CSS reads --hig-font-sans (hig#65): with no host font bridge the button renders in a loaded Bloxwap face.
  const face = await action.evaluate(async el => {
    await document.fonts.ready;
    const family = getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/["']/g, '');
    return { family, loaded: [...document.fonts].some(font => font.family.replace(/["']/g, '') === family && font.status === 'loaded') };
  });
  expect(face.family).toMatch(/bloxwap/i);
  expect(face.loaded).toBe(true);
  await expect(page.locator('.code-window pre')).toHaveAttribute('tabindex', '0');
});

test('shared shell, install, footer, and search controls meet minimum targets', async ({ page, baseURL }) => {
  await page.goto(baseURL!);
  const minimum = await page.evaluate(() => matchMedia('(pointer: coarse)').matches ? 48 : 44);
  await expectMinimumTargets(page.locator('#nd-nav a, #nd-nav button'), minimum);
  await expectMinimumTargets(page.locator('.package-install [role="tab"], .install-command .hig-button'), minimum);
  await expectMinimumTargets(page.locator('.footer-lockup, .footer-col a, .footer-base a'), minimum);
  await page.getByRole('button', { name: /search/i }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectMinimumTargets(page.locator('.search-header input, .search-header button'), minimum);
  await page.getByRole('combobox').fill('intensity');
  await expect(page.getByRole('option').first()).toBeVisible();
  await expectMinimumTargets(page.getByRole('option'), minimum);
});

test('docs navigation and code controls use shared cards, targets, and visible focus', async ({ page, baseURL, isMobile }) => {
  await page.goto(new URL('docs/', baseURL!).href);
  const minimum = await page.evaluate(() => matchMedia('(pointer: coarse)').matches ? 48 : 44);
  const figure = page.locator('figure.shiki').first();
  await expect(figure).toHaveCSS('border-top-width', '0px');
  await expect(figure).toHaveCSS('border-top-left-radius', '14px');
  const colors = await figure.evaluate(element => {
    const probe = document.createElement('div');
    probe.style.color = 'var(--hig-surface)';
    element.appendChild(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return { actual: getComputedStyle(element).backgroundColor, expected };
  });
  expect(colors.actual).toBe(colors.expected);
  await expectMinimumTargets(page.locator('#nd-page button'), minimum);
  await expectMinimumTargets(page.locator('#nd-subnav a, #nd-subnav button'), minimum);
  await expectMinimumTargets(page.locator('#nd-docs-layout header button'), minimum);
  const anchor = page.locator('.group\\/heading > button').first();
  await anchor.focus();
  await expect(anchor).toHaveCSS('opacity', '1');
  await expect(anchor).toHaveCSS('outline-style', 'solid');
  await expect(anchor).toHaveCSS('outline-width', '2px');
  if (isMobile) {
    await page.locator('[data-toc-popover-trigger]').click();
    await expect(page.locator('[data-toc-popover-content]')).toBeVisible();
    await expectMinimumTargets(page.locator('[data-toc-popover-content] a'), minimum);
    await page.locator('[data-toc-popover-trigger]').click();
    await page.getByRole('button', { name: 'Open Sidebar', exact: true }).first().click();
    await expect(page.locator('#nd-sidebar-mobile')).toBeVisible();
    await expect(page.getByRole('link', { name: 'API', exact: true }).first()).toBeVisible();
  } else {
    await expectMinimumTargets(page.locator('#nd-toc a'), minimum);
  }
  await expectMinimumTargets(page.locator('#nd-sidebar a, #nd-sidebar button, #nd-sidebar-mobile a, #nd-sidebar-mobile button'), minimum);
});

test('mobile sidebar traps focus, handles nested search and Escape, and restores its opener on reopen', async ({ page, baseURL, isMobile }) => {
  test.skip(!isMobile, 'mobile drawer behavior');
  await page.goto(new URL('docs/', baseURL!).href);
  const opener = page.getByRole('button', { name: 'Open Sidebar', exact: true });
  await expect(opener).toHaveAttribute('aria-haspopup', 'dialog');
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Documentation navigation', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(page.locator('[data-layout-main]')).toHaveAttribute('inert', '');
  await expect(page.locator('#nd-subnav')).toHaveAttribute('inert', '');
  await expect(dialog.getByRole('button', { name: 'Close Sidebar', exact: true })).toBeFocused();

  const controls = dialog.locator('a[href], button:not([disabled])');
  const first = controls.first();
  const last = controls.last();
  await last.focus();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#nd-sidebar-mobile')).toBeHidden();
  await expect(page.locator('#nd-sidebar-mobile')).toHaveAttribute('inert', '');
  await expect(page.locator('[data-layout-main]')).not.toHaveAttribute('inert', '');
  await expect(opener).toBeFocused();

  await opener.click();
  const closeButton = dialog.getByRole('button', { name: 'Close Sidebar', exact: true });
  await expect(closeButton).toBeFocused();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  const search = page.getByRole('dialog', { name: 'Search', exact: true });
  await expect(search).toBeVisible();
  await expect(search.getByRole('combobox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(closeButton).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#nd-sidebar-mobile')).toBeHidden();
  await expect(page.locator('#nd-sidebar-mobile')).toHaveAttribute('inert', '');
  await expect(opener).toBeFocused();
});

test('install tabs and preset grid remain readable at 320px and 200% text', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(baseURL!);
  await page.evaluate(() => document.fonts.ready);
  const tabs = page.getByRole('tablist', { name: 'Package manager' });
  const presetGrid = page.locator('.preset-grid');
  const expectTabsContained = async () => {
    await expect(tabs).toBeVisible();
    await expect.poll(() => tabs.evaluate((list, eps) => {
      const container = list.getBoundingClientRect();
      return [...list.querySelectorAll('[role="tab"]')].flatMap(tab => {
        const rect = tab.getBoundingClientRect();
        return rect.left + eps >= container.left && rect.right - eps <= container.right ? [] : [tab.textContent ?? 'tab'];
      });
    }, SUBPIXEL_EPSILON)).toEqual([]);
  };
  const columnCount = async () => {
    await expect(presetGrid).toBeVisible();
    return presetGrid.evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
  };
  await expectTabsContained();
  await expect.poll(columnCount).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect.poll(columnCount).toBe(1);
  await expectTabsContained();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const overflowingPresets = await page.locator('.preset').evaluateAll(presets => presets.flatMap(preset => preset.scrollWidth > preset.clientWidth ? [preset.textContent ?? 'preset'] : []));
  expect(overflowingPresets).toEqual([]);
});
