'use strict';
// What the window's themes need besides their colours: how the suite's list of themes is read, the names of the looks and the
// colour tokens, and when a look is switched off. Which themes there are, what they're called and how they're grouped come from
// the list in the suite's shared themes file (theme/themes.json there, src/theme/themes.json here), so a theme added to the
// suite is offered with no change here. No colour is written here (see src/main/theme/loader.js).
// These are the window's themes. Press's book themes, which design the printed page, are a different thing (theme.js).

const THEME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const LIST_VERSION = 1;
const isLabel = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= 80 && !/[\u0000-\u001f]/.test(value);

// The suite's list of themes, checked: { groups: [{ id, label }], themes: [{ id, label, tone, group, flat, aliases, swatch }] }.
// Returns { problem } where it isn't one this version can offer.
function readThemeList(text) {
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    return { problem: 'themes.json can’t be read' };
  }
  if (list?.version !== LIST_VERSION) return { problem: 'themes.json is a version RT Press doesn’t read' };
  const bad = { problem: 'themes.json lists something that is not a theme' };
  if (!Array.isArray(list.groups) || !list.groups.length || !Array.isArray(list.themes) || !list.themes.length) return bad;
  if (!list.groups.every((g) => THEME_ID.test(g?.id ?? '') && isLabel(g.label))) return bad;
  const groups = list.groups.map(({ id, label }) => ({ id, label }));
  const known = new Set(groups.map((g) => g.id));
  const fine = (t) => typeof t?.id === 'string' && THEME_ID.test(t.id) && isLabel(t.label) && (t.tone === 'light' || t.tone === 'dark') && known.has(t.group) && typeof t.flat === 'boolean'
    && Array.isArray(t.aliases) && t.aliases.every(isLabel) && ['desk', 'page', 'accent'].every((key) => HEX.test(t.swatch?.[key] ?? ''));
  if (!list.themes.every(fine) || new Set(list.themes.map((t) => t.id)).size !== list.themes.length) return bad;
  const themes = list.themes.map(({ id, label, tone, group, flat, aliases, swatch }) => ({ id, label, tone, group, flat, aliases: [...aliases], swatch: { desk: swatch.desk, page: swatch.page, accent: swatch.accent } }));
  return { groups, themes };
}

// Without the suite's themes there are still the system's own light and dark, under the suite's ids and names for them, so a
// choice carries over when the themes arrive.
const SYSTEM_THEMES = Object.freeze([
  Object.freeze({ id: 'light', label: 'Paper', tone: 'light', group: null, flat: false, aliases: [] }),
  Object.freeze({ id: 'dark', label: 'Night', tone: 'dark', group: null, flat: false, aliases: [] }),
]);

// The theme a saved name means: its own id, or an older name the list gives it. null where the list has neither.
const resolveTheme = (saved, themes) => themes.find((t) => t.id === saved || t.aliases?.includes(saved))?.id ?? null;

// The theme to put on the window: the one chosen if the list has it; for Follow System (Auto), or for a name the list hasn't,
// Night or Paper by the system's light or dark. null means none can be applied, and the window keeps the system's own colours.
function effectiveTheme(setting, available, prefersDark) {
  const chosen = setting && setting !== 'system' ? resolveTheme(setting, available) : null;
  return chosen ?? resolveTheme(prefersDark ? 'dark' : 'light', available);
}

const KNOWN_LOOKS = [{ id: 'solid', label: 'Solid' }, { id: 'metallic', label: 'Metallic' }, { id: 'glass', label: 'Glass' }, { id: 'crystal', label: 'Crystal' }];
const inWords = (id) => id.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const orderLooks = (ids) => [...new Set(['solid', ...ids])]
  .sort((a, b) => (KNOWN_LOOKS.findIndex((l) => l.id === a) + 1 || 99) - (KNOWN_LOOKS.findIndex((l) => l.id === b) + 1 || 99))
  .map((id) => KNOWN_LOOKS.find((l) => l.id === id) ?? { id, label: inWords(id) });

// The colour vocabulary. Every theme defines every one, whether or not an app uses it.
const TOKENS = [
  '--desk', '--desk-grain', '--chrome', '--chrome-border', '--page', '--page-shadow', '--desk-fill', '--toolbar-fill', '--tabstrip-fill', '--sidebar-fill',
  '--text', '--text-soft', '--muted', '--heading', '--link', '--on-accent',
  '--accent', '--accent-2', '--accent-soft',
  '--rule', '--rule-strong', '--sel', '--mark', '--btn-hover',
  '--code-bg', '--code-border', '--inline-code-bg', '--inline-code-text', '--table-head', '--table-stripe', '--quote-bar', '--quote-bg',
  '--add-fill', '--del-fill', '--add-text', '--del-text',
  '--inverse-bg', '--inverse-fg',
];

// The look to draw: the one chosen, unless the file hasn't it, or the theming file says it is switched off: for a flat theme
// (High Contrast), for the system's forced colours, for people who asked for more contrast, and (Glass only) for people who
// asked for less transparency. `theme` is the theme from the list, or null.
function effectiveLook(setting, theme, looks, media = {}) {
  if (!theme || theme.flat || media.forcedColors || media.moreContrast) return 'solid';
  if (setting === 'glass' && media.reducedTransparency) return 'solid';
  return looks.some((l) => l.id === setting) ? setting : 'solid';
}

module.exports = { SYSTEM_THEMES, TOKENS, effectiveLook, effectiveTheme, orderLooks, readThemeList, resolveTheme };
