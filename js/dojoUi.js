/**
 * Architecture Dojo (アーキテクチャ道場) — UI.
 *
 * A full-screen modal with three views: the scenario picker, the play view
 * (design the diagram, then watch the simulation) and the debrief. All rules
 * and scoring live in js/dojoEngine.js; this module only draws what the engine
 * returns and animates it.
 *
 * Public API: initDojo({ getExam, ... }), openDojo({ scenarioId? }).
 * Other modules can also open it without importing this file:
 *   window.dispatchEvent(new CustomEvent('asn:open-dojo', { detail: { scenarioId } }))
 */

import { t, getLocale, onLocaleChange } from './i18n.js';
import { escapeHtml } from './utils.js';
import { addXp } from './storage.js';
import { trackEvent } from './analytics.js';
import { DOJO_CATALOG } from './data/dojo-catalog.js';
import {
  GENRES,
  LANE_COUNT,
  describeDesign,
  describeNode,
  isComplete,
  localize,
  missingSlots,
  resolveOptions,
  shownOptions,
  simulate,
  sumMetric,
  attrValue,
  ATTRIBUTES,
} from './dojoEngine.js';
import {
  DOJO_XP,
  getDojoOfTheDay,
  loadDojoProgress,
  localDayString,
  recordDojoRun,
  summarizeDojo,
} from './dojoProgress.js';

export { getDojoOfTheDay, getDojoSummary } from './dojoProgress.js';

// Captured at module evaluation: the app rewrites the hash to the selected exam
// during boot, so a `#dojo` deep link has to be read before that happens.
const INITIAL_HASH = typeof location !== 'undefined' ? String(location.hash || '') : '';

const SPEEDS = [1, 2, 4];
const INTRO_SECONDS = 1.1;
const OUTRO_SECONDS = 0.9;
const PARTICLE_POOL = 84;
const BURST_POOL = 28;

const deps = {
  getExam: () => null,
  openModal: null,
  closeModal: null,
  onXp: null,
  celebrate: null,
  mascot: null,
};

const state = {
  ready: false,
  view: 'picker', // 'picker' | 'play' | 'debrief'
  mode: 'design', // inside the play view: 'design' | 'sim'
  genre: null, // the genre whose scenarios the picker lists
  lists: {}, // genre -> { ids, all }: the order of its cards and whether all are shown, kept while the dojo is open
  scenario: null,
  selections: {},
  drafts: {},
  sheetSlot: null,
  result: null,
  reward: null,
  modelOpen: false,
  run: null,
  vertical: false,
  speed: 1,
};

let modal = null;
let bodyEl = null;
let liveEl = null;
let resizeObserver = null;
let openRequest = 0; // the latest request to open a scenario or the picker
let diagram = null; // { scenario, layout, nodeEls, svg, fx, ... } for the mounted diagram

const $ = (selector, root = modal) => root?.querySelector(selector) || null;
const tx = (text) => localize(text, getLocale());
const esc = (text) => escapeHtml(tx(text));

// ─── labels that must stay literal for the i18n key scan ─────

function levelLabel(level) {
  switch (level) {
    case 'foundational': return t('dojo.level.foundational');
    case 'professional': return t('dojo.level.professional');
    case 'specialty': return t('dojo.level.specialty');
    default: return t('dojo.level.associate');
  }
}

function genreLabel(genre) {
  switch (genre) {
    case 'web': return t('dojo.genre.web');
    case 'app': return t('dojo.genre.app');
    case 'db': return t('dojo.genre.db');
    case 'migrate': return t('dojo.genre.migrate');
    case 'resilience': return t('dojo.genre.resilience');
    case 'security': return t('dojo.genre.security');
    case 'network': return t('dojo.genre.network');
    case 'data': return t('dojo.genre.data');
    case 'ai': return t('dojo.genre.ai');
    default: return t('dojo.genre.ops');
  }
}

function sourceLabel(kind) {
  return kind === 'case' ? t('dojo.source.case') : t('dojo.source.pattern');
}

function pillarLabel(pillar) {
  switch (pillar) {
    case 'reliability': return t('dojo.pillar.reliability');
    case 'performance': return t('dojo.pillar.performance');
    case 'cost': return t('dojo.pillar.cost');
    case 'security': return t('dojo.pillar.security');
    default: return t('dojo.pillar.operations');
  }
}

function latencyLabel(level) {
  switch (Math.round(level)) {
    case 0: return t('dojo.sim.latency0');
    case 1: return t('dojo.sim.latency1');
    case 2: return t('dojo.sim.latency2');
    default: return t('dojo.sim.latency3');
  }
}

function verdictLabel(verdict) {
  switch (verdict) {
    case 'bad': return t('dojo.debrief.verdictBad');
    case 'warn': return t('dojo.debrief.verdictWarn');
    default: return t('dojo.debrief.verdictGood');
  }
}

function metricLabel(metric) {
  switch (metric) {
    case 'ops': return t('dojo.play.ops');
    case 'idleCost': return t('dojo.play.idleCost');
    default: return t('dojo.play.cost');
  }
}

// ─── glyphs (original line drawings; not AWS architecture icons) ───

const GLYPH_PATHS = {
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.4 2.7-5 5.5-5s4.9 1.6 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.2 14.2c2.6-.2 4.1 1.5 4.6 4.3"/>',
  attacker: '<ellipse cx="12" cy="13.5" rx="4.2" ry="5.2"/><path d="M12 8.3v10.4M9 6l1.6 2.6M15 6l-1.6 2.6M4.5 10l3.6 1.6M19.5 10l-3.6 1.6M4 15h3.8M20 15h-3.8M5 20l3.2-2.2M19 20l-3.2-2.2"/>',
  onprem: '<path d="M4 20V6.5L12 4v16M12 9l8 2v9M3 20h18"/><path d="M7 9.5h2M7 13h2M7 16.5h2M15 13.5h2M15 17h2"/>',
  internet: '<circle cx="12" cy="12" r="8.2"/><path d="M3.8 12h16.4M12 3.8c2.6 2.4 3.8 5.1 3.8 8.2s-1.2 5.8-3.8 8.2c-2.6-2.4-3.8-5.1-3.8-8.2s1.2-5.8 3.8-8.2z"/>',
  dns: '<path d="M12 3.5v17M8.5 20.5h7"/><path d="M12 5.5h6.2l1.8 2-1.8 2H12zM12 11.5H6.3l-1.8 2 1.8 2H12z"/>',
  edge: '<circle cx="12" cy="12" r="6.2"/><path d="M5.8 12h12.4M12 5.8c1.9 1.8 2.8 3.9 2.8 6.2s-.9 4.4-2.8 6.2c-1.9-1.8-2.8-3.9-2.8-6.2s.9-4.4 2.8-6.2z"/><path d="M3.2 6.2l1.7 1.7M20.8 6.2l-1.7 1.7M3.2 17.8l1.7-1.7M20.8 17.8l-1.7-1.7"/>',
  lb: '<circle cx="5.5" cy="12" r="2.2"/><path d="M7.7 12H12M12 12l5.2-5.4M12 12h5.4M12 12l5.2 5.4"/><circle cx="19" cy="5.5" r="1.6"/><circle cx="19.4" cy="12" r="1.6"/><circle cx="19" cy="18.5" r="1.6"/>',
  gateway: '<path d="M5 20V9a7 7 0 0 1 14 0v11"/><path d="M3 20h18"/><path d="M9 14h6M12.6 11.4L15 14l-2.4 2.6"/>',
  compute: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 3.5V6M15 3.5V6M9 18v2.5M15 18v2.5M3.5 9H6M3.5 15H6M18 9h2.5M18 15h2.5"/>',
  function: '<path d="M13.5 3.5L6.5 13h4.8l-.8 7.5 7-9.5h-4.8z"/>',
  container: '<path d="M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z"/><path d="M4.5 7.7L12 12l7.5-4.3M12 12v8.5"/>',
  database: '<ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v11c0 1.7 3.1 3 7 3s7-1.3 7-3v-11"/><path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  cache: '<rect x="4" y="6.5" width="16" height="9.5" rx="1.8"/><path d="M7.5 16v3M12 16v3M16.5 16v3"/><path d="M12.8 8.2l-2.6 3.3h3.2l-2.4 3"/>',
  storage: '<path d="M4.5 7l1.8 11.2c.2 1.2 2.7 2.3 5.7 2.3s5.5-1.1 5.7-2.3L19.5 7"/><ellipse cx="12" cy="7" rx="7.5" ry="3"/>',
  backup: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4 4.5v3.2h3.2"/><path d="M12 8v4.3l2.8 1.8"/>',
  queue: '<rect x="3.5" y="7" width="4" height="8" rx="1"/><rect x="10" y="7" width="4" height="8" rx="1"/><rect x="16.5" y="7" width="4" height="8" rx="1"/><path d="M5 19.5h13.5M16.6 17.6l2.1 1.9-2.1 1.9"/>',
  topic: '<circle cx="12" cy="12" r="2.2"/><path d="M7.6 7.6a6.2 6.2 0 0 0 0 8.8M16.4 7.6a6.2 6.2 0 0 1 0 8.8M4.8 4.8a10.2 10.2 0 0 0 0 14.4M19.2 4.8a10.2 10.2 0 0 1 0 14.4"/>',
  shield: '<path d="M12 3.5l7 2.6v5.4c0 4.3-2.7 7.5-7 9-4.3-1.5-7-4.7-7-9V6.1z"/><path d="M8.8 12.2l2.3 2.3 4.2-4.6"/>',
  key: '<circle cx="8" cy="12" r="3.8"/><path d="M11.8 12h8.7M17 12v3M20 12v2.2"/>',
  link: '<circle cx="5" cy="12" r="2.4"/><circle cx="19" cy="12" r="2.4"/><path d="M7.4 12h9.2"/><path d="M9.5 9.2h5M9.5 14.8h5"/>',
  vpn: '<rect x="6" y="11" width="12" height="8.5" rx="2"/><path d="M8.5 11V8.5a3.5 3.5 0 0 1 7 0V11"/><path d="M12 14.2v2.2"/>',
  hub: '<circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="4.5" r="1.7"/><circle cx="12" cy="19.5" r="1.7"/><circle cx="4.5" cy="12" r="1.7"/><circle cx="19.5" cy="12" r="1.7"/><path d="M12 6.2v3.2M12 14.6v3.2M6.2 12h3.2M14.6 12h3.2"/>',
  network: '<path d="M7.2 18.5a4.2 4.2 0 0 1-.6-8.4 5.6 5.6 0 0 1 10.8 1.2 3.7 3.7 0 0 1-.6 7.2z"/>',
  config: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
  none: '<circle cx="12" cy="12" r="7.5" stroke-dasharray="3 3"/><path d="M7 17L17 7"/>',
  model: '<path d="M10.5 4.5l1.7 4.8 4.8 1.7-4.8 1.7-1.7 4.8-1.7-4.8L4 11l4.8-1.7z"/><path d="M18 15l.8 2.2 2.2.8-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M8 9.2h5M8 11.8h3.2"/>',
  stream: '<path d="M3.5 7.5c2.8-2.6 5.7-2.6 8.5 0s5.7 2.6 8.5 0M3.5 12.5c2.8-2.6 5.7-2.6 8.5 0s5.7 2.6 8.5 0M3.5 17.5c2.8-2.6 5.7-2.6 8.5 0s5.7 2.6 8.5 0"/>',
  report: '<path d="M4 4v16h16"/><path d="M8.5 16.5v-4M12.5 16.5V8M16.5 16.5v-6"/>',
  account: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.2"/><circle cx="9" cy="11" r="2"/><path d="M5.8 16c.4-1.8 1.6-2.6 3.2-2.6s2.8.8 3.2 2.6M14.8 10.2h3M14.8 13.4h3"/>',
  workflow: '<rect x="9" y="3.5" width="6" height="4.6" rx="1.2"/><rect x="3.5" y="15.9" width="6" height="4.6" rx="1.2"/><rect x="14.5" y="15.9" width="6" height="4.6" rx="1.2"/><path d="M12 8.1V12M6.5 15.9V12h11v3.9"/>',
};

const GENRE_GLYPH = {
  web: 'edge', app: 'function', db: 'database', migrate: 'onprem', resilience: 'backup', security: 'shield', network: 'hub', data: 'report', ai: 'model', ops: 'config',
};

const GLYPH_CATEGORY = {
  users: 'actor', onprem: 'actor', internet: 'actor', attacker: 'threat',
  dns: 'net', edge: 'net', lb: 'net', gateway: 'net', link: 'net', vpn: 'net', hub: 'net', network: 'net',
  compute: 'compute', function: 'compute', container: 'compute',
  database: 'data', cache: 'data',
  storage: 'storage', backup: 'storage',
  queue: 'messaging', topic: 'messaging',
  shield: 'security', key: 'security',
  config: 'config', none: 'none',
  model: 'compute', search: 'data', stream: 'messaging', report: 'data', account: 'security', workflow: 'messaging',
};

const EVENT_ICON_PATHS = {
  outage: '<path d="M13.5 3.5L6.5 13h4.8l-.8 7.5 7-9.5h-4.8z"/>',
  surge: '<path d="M3.5 17.5l5.5-5.5 3.5 3.5 7.5-8"/><path d="M15 7.5h5v5"/>',
  attack: GLYPH_PATHS.attacker,
  globe: GLYPH_PATHS.internet,
  update: '<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5"/><path d="M20 4.5v3.2h-3.2"/>',
  idle: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
  crash: '<circle cx="12" cy="12" r="8"/><path d="M9 9l6 6M15 9l-6 6"/>',
  poison: '<path d="M12 4l8.5 15h-17z"/><path d="M12 10v4.2M12 16.8h.01"/>',
  leak: GLYPH_PATHS.key,
  transfer: '<path d="M4 8.5h14M14.5 5l3.5 3.5-3.5 3.5M20 15.5H6M9.5 12L6 15.5 9.5 19"/>',
  grow: '<rect x="4.5" y="4.5" width="15" height="15" rx="3"/><path d="M12 8.5v7M8.5 12h7"/>',
};

function glyphSvg(id, size = 20) {
  const body = GLYPH_PATHS[id] || GLYPH_PATHS.none;
  return `<svg class="dojo-glyph" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

function iconSvg(paths, size = 18, cls = 'dojo-icon') {
  return `<svg class="${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

const ICONS = {
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  skip: '<path d="M5.5 5.5v13l8.5-6.5zM17.5 5.5v13"/>',
  check: '<path d="M5.5 12.5l4.2 4.2 8.8-9.4"/>',
  cross: '<path d="M7 7l10 10M17 7L7 17"/>',
  dot: '<circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>',
  chevron: '<path d="M9.5 6l6 6-6 6"/>',
  reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4 4.5v3.2h3.2"/>',
  share: '<circle cx="6.5" cy="12" r="2.3"/><circle cx="17.5" cy="6" r="2.3"/><circle cx="17.5" cy="18" r="2.3"/><path d="M8.6 10.9l6.8-3.8M8.6 13.1l6.8 3.8"/>',
  warn: '<path d="M12 4l8.5 15h-17z"/><path d="M12 10v4.2M12 16.8h.01"/>',
  book: '<path d="M5 5.5c2.5-.9 4.8-.6 7 .8 2.2-1.4 4.5-1.7 7-.8v12.5c-2.5-.9-4.8-.6-7 .8-2.2-1.4-4.5-1.7-7-.8z"/><path d="M12 6.3v12.5"/>',
  external: '<path d="M13.5 5.5h5v5M18.5 5.5l-7.5 7.5M10.5 7H6.5v10.5H17v-4"/>',
  star: '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"/>',
  bulb: '<path d="M9 17.5h6M10 20.5h4M8.2 14.2A6 6 0 1 1 15.8 14.2c-.6.6-.9 1.2-1 2.1H9.2c-.1-.9-.4-1.5-1-2.1z"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  tap: '<path d="M10 10l9.5 3.8-4 1.5-1.5 4z"/><path d="M5.5 5.5l2 2M10 3.5V6M3.5 10H6"/>',
  calm: '<path d="M3.5 12h4l2-5 3.5 10 2.5-5h5"/>',
};

function starsHtml(count, { size = 18, animate = false } = {}) {
  let html = `<span class="dojo-stars${animate ? ' dojo-stars--reveal' : ''}" role="img" aria-label="${escapeHtml(t('dojo.debrief.stars', { stars: count }))}">`;
  for (let i = 1; i <= 3; i += 1) {
    html += `<svg class="dojo-star${i <= count ? ' is-on' : ''}" style="--i:${i - 1}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false">${ICONS.star}</svg>`;
  }
  return `${html}</span>`;
}

// ─── text helpers ────────────────────────────────────────────

/** Visual width in "em-ish" units: full-width characters count 1, the rest about half. */
function textUnits(str) {
  let units = 0;
  for (const ch of str) units += ch.charCodeAt(0) > 0x2e7f ? 1 : /[A-Z0-9MW]/.test(ch) ? 0.64 : ch === ' ' ? 0.32 : 0.54;
  return units;
}

/** Break a label into at most two lines that fit `maxUnits` each. */
function wrapLabel(text, maxUnits) {
  const raw = String(text || '');
  if (raw.includes('\n')) return raw.split('\n').slice(0, 2);
  if (textUnits(raw) <= maxUnits) return [raw];
  const words = raw.split(' ');
  if (words.length > 1) {
    let best = null;
    for (let i = 1; i < words.length; i += 1) {
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      const worst = Math.max(textUnits(a), textUnits(b));
      if (!best || worst < best.worst) best = { a, b, worst };
    }
    return [best.a, best.b];
  }
  const chars = [...raw];
  const half = Math.ceil(chars.length / 2);
  return [chars.slice(0, half).join(''), chars.slice(half).join('')];
}

function fmt(n) {
  try {
    return Number(n || 0).toLocaleString(getLocale());
  } catch {
    return String(n || 0);
  }
}

function announce(message) {
  if (!liveEl) return;
  liveEl.textContent = '';
  // A fresh text node makes screen readers announce repeated messages too.
  window.setTimeout(() => { if (liveEl) liveEl.textContent = message; }, 30);
}

function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** `?dojoSpeed=N` shortens the simulation timers (used by the browser tests). */
function speedBoost() {
  try {
    const value = Number(new URLSearchParams(location.search).get('dojoSpeed'));
    return Number.isFinite(value) && value >= 1 ? Math.min(400, value) : 1;
  } catch {
    return 1;
  }
}

// ─── diagram geometry ────────────────────────────────────────

function computeLayout(scenario, vertical) {
  const g = vertical
    ? { cellL: 116, cellN: 114, nodeW: 100, nodeH: 74, padL: 8, padT: 6, padR: 8, padB: 8, top: 12 }
    : { cellL: 172, cellN: 124, nodeW: 118, nodeH: 82, padL: 12, padT: 8, padR: 12, padB: 10, top: 22 };
  const layers = scenario.layers;
  const width = vertical ? g.padL + g.padR + LANE_COUNT * g.cellN : g.padL + g.padR + layers * g.cellL;
  const height = vertical ? g.padT + g.padB + layers * g.cellL : g.padT + g.padB + LANE_COUNT * g.cellN;
  // Horizontal: the bottom lane keeps its free strip below the node, where its zone label goes.
  const center = (node) => (vertical
    ? { x: g.padL + node.lane * g.cellN + g.cellN / 2, y: g.padT + node.layer * g.cellL + g.top + g.nodeH / 2 }
    : { x: g.padL + node.layer * g.cellL + g.cellL / 2, y: g.padT + node.lane * g.cellN + (node.lane === LANE_COUNT - 1 ? g.top - 6 : g.top) + g.nodeH / 2 });
  const zoneRect = (zone) => {
    const [l0, l1] = zone.layers;
    const [n0, n1] = zone.lanes;
    return vertical
      ? { x: g.padL + n0 * g.cellN + 3, y: g.padT + l0 * g.cellL + 3, w: (n1 - n0 + 1) * g.cellN - 6, h: (l1 - l0 + 1) * g.cellL - 6 }
      : { x: g.padL + l0 * g.cellL + 4, y: g.padT + n0 * g.cellN + 3, w: (l1 - l0 + 1) * g.cellL - 8, h: (n1 - n0 + 1) * g.cellN - 6 };
  };
  const points = new Map();
  for (const node of scenario.nodes) points.set(node.id, { ...center(node), layer: node.layer, lane: node.lane });
  return { vertical, width, height, nodeW: g.nodeW, nodeH: g.nodeH, points, zoneRect };
}

/** Cubic Bézier between two nodes, leaving and entering on the sides that face each other. */
function edgeGeometry(layout, fromId, toId) {
  const a = layout.points.get(fromId);
  const b = layout.points.get(toId);
  if (!a || !b) return null;
  const v = layout.vertical;
  const halfAlong = v ? layout.nodeH / 2 : layout.nodeW / 2;
  const halfAcross = v ? layout.nodeW / 2 : layout.nodeH / 2;
  const along = (p, d) => (v ? { x: p.x, y: p.y + d } : { x: p.x + d, y: p.y });
  const across = (p, d) => (v ? { x: p.x + d, y: p.y } : { x: p.x, y: p.y + d });
  const dl = b.layer - a.layer;
  let p0;
  let p1;
  let c1;
  let c2;
  if (dl !== 0) {
    const s = Math.sign(dl);
    p0 = along(a, s * (halfAlong + 1));
    p1 = along(b, -s * (halfAlong + 1));
    const dist = Math.abs(v ? p1.y - p0.y : p1.x - p0.x);
    const k = Math.max(16, dist * 0.46);
    c1 = along(p0, s * k);
    c2 = along(p1, -s * k);
  } else {
    const s = Math.sign(b.lane - a.lane) || 1;
    p0 = across(a, s * (halfAcross + 1));
    p1 = across(b, -s * (halfAcross + 1));
    c1 = p0;
    c2 = p1;
  }
  const len = (Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(c1.x - p0.x, c1.y - p0.y) + Math.hypot(c2.x - c1.x, c2.y - c1.y) + Math.hypot(p1.x - c2.x, p1.y - c2.y)) / 2;
  const r = (n) => Math.round(n * 10) / 10;
  return {
    p0, p1, c1, c2,
    length: Math.max(1, len),
    d: `M${r(p0.x)} ${r(p0.y)}C${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(p1.x)} ${r(p1.y)}`,
  };
}

function bezierPoint(geom, u) {
  const m = 1 - u;
  const a = m * m * m;
  const b = 3 * m * m * u;
  const c = 3 * m * u * u;
  const d = u * u * u;
  return {
    x: a * geom.p0.x + b * geom.c1.x + c * geom.c2.x + d * geom.p1.x,
    y: a * geom.p0.y + b * geom.c1.y + c * geom.c2.y + d * geom.p1.y,
  };
}

// ─── diagram rendering ───────────────────────────────────────

function nodeMarkup(scenario, node, layout, selections) {
  const info = describeNode(scenario, node, selections);
  const p = layout.points.get(node.id);
  const w = layout.nodeW;
  const h = layout.nodeH;
  const v = layout.vertical;
  const tile = v ? 26 : 30;
  const tileY = -h / 2 + (v ? 6 : 8);
  const fontSize = v ? 10.5 : 11.5;
  const lineGap = v ? 12.5 : 14;
  const maxUnits = (w - 10) / fontSize;
  const lines = wrapLabel(tx(info.short), maxUnits);
  const textTop = tileY + tile + (v ? 13 : 15);
  const firstY = lines.length === 1 ? textTop + lineGap / 2 : textTop;
  const label = lines.map((line, i) => `<tspan x="0" y="${firstY + i * lineGap}">${escapeHtml(line)}</tspan>`).join('');
  const category = GLYPH_CATEGORY[info.glyph] || 'none';
  const scale = (tile - 8) / 24;
  const glyph = `<g class="dojo-node__glyph" transform="translate(${-(tile - 8) / 2} ${tileY + 4}) scale(${scale.toFixed(3)})" fill="none" stroke="currentColor" stroke-width="${(1.7 / scale * 0.82).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">${GLYPH_PATHS[info.glyph] || GLYPH_PATHS.none}</g>`;
  const slotAttr = node.slot ? ` data-slot="${escapeHtml(node.slot)}"` : '';
  return `<g class="dojo-node cat-${category}${node.slot ? ' is-slot' : ''}" data-node="${escapeHtml(node.id)}"${slotAttr} transform="translate(${p.x} ${p.y})">
    <rect class="dojo-node__focus" x="${-w / 2 - 4}" y="${-h / 2 - 4}" width="${w + 8}" height="${h + 8}" rx="17"/>
    <g class="dojo-node__inner">
      <rect class="dojo-node__stack" x="${-w / 2 + 5}" y="${-h / 2 - 5}" width="${w}" height="${h}" rx="13"/>
      <rect class="dojo-node__box" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="13"/>
      <rect class="dojo-node__hatch" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="13" fill="url(#dojoHatch)"/>
      <rect class="dojo-node__tile" x="${-tile / 2}" y="${tileY}" width="${tile}" height="${tile}" rx="8"/>
      ${glyph}
      <text class="dojo-node__q" x="0" y="${tileY + tile - 6}" text-anchor="middle">?</text>
      <text class="dojo-node__label" text-anchor="middle" font-size="${fontSize}">${label}</text>
      <g class="dojo-node__mark" transform="translate(${w / 2 - 7} ${-h / 2 + 7})"><circle r="9"/><path class="dojo-mark dojo-mark--down" d="M-3.6 -3.6L3.6 3.6M3.6 -3.6L-3.6 3.6"/><path class="dojo-mark dojo-mark--alert" d="M0 -4.4V1M0 4.2v.1"/><path class="dojo-mark dojo-mark--up" d="M-3.8 2L0 -3.2 3.8 2"/><path class="dojo-mark dojo-mark--plus" d="M-4 0H4M0 -4V4"/><path class="dojo-mark dojo-mark--edit" d="M-3.6 3.6l.5-2.3 4.8-4.8 1.8 1.8-4.8 4.8z"/></g>
    </g>
  </g>`;
}

function slotAria(scenario, slot, selections) {
  const option = resolveOptions(scenario, selections)[slot.id];
  return option
    ? t('dojo.play.slotAria', { slot: tx(slot.label), option: tx(option.name) })
    : t('dojo.play.slotAriaUnset', { slot: tx(slot.label) });
}

/** Build the SVG for the current scenario / selections / orientation and mount it in the stage. */
function mountDiagram() {
  const stage = $('.dojo-stage__canvas');
  const scenario = state.scenario;
  if (!stage || !scenario) return;
  const layout = computeLayout(scenario, state.vertical);
  const view = describeDesign(scenario, state.selections);

  const zones = (scenario.zones || []).map((zone) => {
    const r = layout.zoneRect(zone);
    const full = tx(zone.label);
    const short = zone.short ? tx(zone.short) : full;
    const text = textUnits(full) * 10.5 + 16 <= r.w ? full : short;
    // Keep the label out of the way of incoming edges: below the nodes in the
    // vertical layout and for zones in the bottom lane, otherwise at the top.
    const atBottom = layout.vertical || zone.lanes[0] === LANE_COUNT - 1;
    const labelY = atBottom ? r.y + r.h - 7 : r.y + 14;
    return `<g class="dojo-zone dojo-zone--${escapeHtml(zone.kind || 'az')}" data-zone="${escapeHtml(zone.id)}">
      <rect class="dojo-zone__box" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="14"/>
      <rect class="dojo-zone__alert" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="14" fill="url(#dojoZoneHatch)"/>
      <text class="dojo-zone__label" x="${r.x + 10}" y="${labelY}" font-size="10.5">${escapeHtml(text)}</text>
    </g>`;
  }).join('');

  const nodes = scenario.nodes.map((node) => nodeMarkup(scenario, node, layout, state.selections)).join('');
  const box = `0 0 ${layout.width} ${layout.height}`;
  stage.innerHTML = `
    <svg class="dojo-svg" viewBox="${box}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="${escapeHtml(t('dojo.play.diagramAria'))}">
      <defs>
        <pattern id="dojoHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="dojo-hatch-line" x1="0" y1="0" x2="0" y2="7"/></pattern>
        <pattern id="dojoZoneHatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="dojo-zone-hatch-line" x1="0" y1="0" x2="0" y2="12"/></pattern>
      </defs>
      <g class="dojo-zones">${zones}</g>
      <g class="dojo-links"></g>
      <g class="dojo-edges"></g>
      <g class="dojo-nodes">${nodes}</g>
      <g class="dojo-badges"></g>
    </svg>
    <svg class="dojo-fx" viewBox="${box}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false"><g class="dojo-fx__bursts"></g><g class="dojo-fx__particles"></g></svg>`;
  const stageEl = $('.dojo-stage');
  if (stageEl) {
    stageEl.style.setProperty('--dojo-ar', `${layout.width} / ${layout.height}`);
    stageEl.setAttribute('data-orient', layout.vertical ? 'v' : 'h');
  }

  const svg = $('.dojo-svg', stage);
  const nodeEls = new Map();
  svg.querySelectorAll('.dojo-node').forEach((el) => nodeEls.set(el.getAttribute('data-node'), el));
  diagram = {
    scenario,
    layout,
    svg,
    fx: $('.dojo-fx', stage),
    nodeEls,
    edgesEl: $('.dojo-edges', stage),
    linksEl: $('.dojo-links', stage),
    badgesEl: $('.dojo-badges', stage),
    particles: [],
    bursts: [],
  };
  applyDiagramView(view, { interactive: state.mode === 'design' });
}

/** Update node states, edges, links and badges in place (no re-layout). */
function applyDiagramView(view, { interactive = false, flash = false } = {}) {
  if (!diagram) return;
  const { scenario, layout, nodeEls } = diagram;
  const firstOfSlot = new Set();
  for (const node of scenario.nodes) {
    const el = nodeEls.get(node.id);
    if (!el) continue;
    const next = view.states[node.id] || 'ok';
    const prev = el.getAttribute('data-state');
    if (prev !== next) {
      el.setAttribute('data-state', next);
      if (flash && next === 'down') {
        el.classList.remove('is-hit');
        void el.getBoundingClientRect();
        el.classList.add('is-hit');
      }
      if (flash && (next === 'promoted' || next === 'scaled')) {
        el.classList.remove('is-pop');
        void el.getBoundingClientRect();
        el.classList.add('is-pop');
      }
    }
    if (!node.slot) continue;
    const slot = scenario.slots.find((s) => s.id === node.slot);
    const populated = !['ghost', 'empty'].includes(next);
    const primary = interactive && populated && !firstOfSlot.has(node.slot);
    if (primary) {
      firstOfSlot.add(node.slot);
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', slotAria(scenario, slot, state.selections));
      el.removeAttribute('aria-hidden');
    } else {
      el.removeAttribute('tabindex');
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
      el.setAttribute('aria-hidden', 'true');
    }
    el.classList.toggle('is-interactive', interactive);
  }

  for (const zone of scenario.zones || []) {
    const el = diagram.svg.querySelector(`.dojo-zone[data-zone="${zone.id}"]`);
    if (el) el.setAttribute('data-state', view.zones[zone.id] || 'ok');
  }

  diagram.edgesEl.innerHTML = view.edges.map((edge) => {
    const geom = edgeGeometry(layout, edge.from, edge.to);
    if (!geom) return '';
    const cls = ['dojo-edge'];
    if (edge.dead) cls.push('is-dead');
    if (edge.dormant) cls.push('is-dormant');
    if (edge.hostile) cls.push('is-hostile');
    if (edge.sink) cls.push('is-sink');
    return `<path class="${cls.join(' ')}" d="${geom.d}"/>`;
  }).join('');

  diagram.linksEl.innerHTML = view.links.map((link) => {
    const geom = edgeGeometry(layout, link.from, link.to);
    return geom ? `<path class="dojo-link dojo-link--${escapeHtml(link.style)}" d="${geom.d}"/>` : '';
  }).join('');

  diagram.badgesEl.innerHTML = Object.entries(view.badges || {}).map(([nodeId, text]) => {
    const p = layout.points.get(nodeId);
    if (!p) return '';
    const label = tx(text);
    const width = Math.min(layout.nodeW + 26, textUnits(label) * 9.6 + 16);
    const y = p.y + layout.nodeH / 2 - 3;
    return `<g transform="translate(${p.x} ${y})"><g class="dojo-badge-pill"><rect x="${-width / 2}" y="-8.5" width="${width}" height="17" rx="8.5"/><text text-anchor="middle" y="3.4" font-size="9.5">${escapeHtml(label)}</text></g></g>`;
  }).join('');
}

// ─── modal shell ─────────────────────────────────────────────

function ensureModal() {
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'dojoModal';
  modal.className = 'modal dojo-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('tabindex', '-1');
  modal.setAttribute('aria-labelledby', 'dojoTitle');
  modal.setAttribute('data-backdrop-close', 'true');
  modal.innerHTML = `
    <div class="modal-content dojo-shell">
      <header class="dojo-header">
        <button type="button" class="dojo-header__btn dojo-header__back" data-dojo-action="back" hidden>${iconSvg(ICONS.back, 20)}</button>
        <div class="dojo-header__titles">
          <h3 id="dojoTitle" class="dojo-header__title" tabindex="-1"></h3>
          <p class="dojo-header__sub"></p>
        </div>
        <button type="button" class="dojo-header__btn dojo-header__close" data-close-modal="dojoModal">${iconSvg(ICONS.close, 20)}</button>
      </header>
      <div class="dojo-body"></div>
      <div class="dojo-sheet" hidden></div>
      <div class="dojo-live" aria-live="polite" role="status"></div>
    </div>`;
  document.body.appendChild(modal);
  bodyEl = $('.dojo-body');
  liveEl = $('.dojo-live');

  modal.addEventListener('click', onModalClick);
  modal.addEventListener('keydown', onModalKeydown);

  // The shared modal code closes on Escape / the close button by hiding the
  // element; notice that here so a running simulation is stopped.
  new MutationObserver(() => {
    if (modal.style.display !== 'block') onModalHidden();
  }).observe(modal, { attributes: true, attributeFilter: ['style'] });

  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(() => onStageResize());
  }
  window.addEventListener('resize', () => onStageResize());
  return modal;
}

function isModalOpen() {
  return Boolean(modal && modal.style.display === 'block');
}

function showModal() {
  ensureModal();
  if (isModalOpen()) return;
  if (typeof deps.openModal === 'function') deps.openModal(modal);
  else {
    modal.style.display = 'block';
    modal.focus({ preventScroll: true });
  }
}

function onModalHidden() {
  stopRun();
  closeSheet({ restoreFocus: false });
  if (state.view === 'play' && state.mode === 'sim') {
    state.mode = 'design';
    state.result = null;
  }
  renderEntry();
}

function setHeader() {
  const title = $('.dojo-header__title');
  const sub = $('.dojo-header__sub');
  const back = $('.dojo-header__back');
  const close = $('.dojo-header__close');
  if (!title) return;
  const inScenario = state.view !== 'picker' && state.scenario;
  title.textContent = inScenario ? tx(state.scenario.title) : t('dojo.title');
  sub.textContent = inScenario ? t('dojo.title') : t('dojo.subtitle');
  back.hidden = !inScenario;
  back.setAttribute('aria-label', t('dojo.back'));
  back.title = t('dojo.back');
  close.setAttribute('aria-label', t('dojo.close'));
  close.title = t('dojo.close');
}

function focusTitle() {
  const title = $('.dojo-header__title');
  if (title && isModalOpen()) title.focus({ preventScroll: true });
}

// ─── picker ──────────────────────────────────────────────────

/** The small diagram on a card, from the `thumb` of the catalogue (scripts/sync-dojo-catalog.mjs). */
function miniDiagram({ layers, zones, edges, nodes }) {
  const cw = 26;
  const ch = 17;
  const cx = (layer) => 3 + layer * cw + cw / 2;
  const cy = (lane) => 3 + lane * ch + ch / 2;
  const frames = zones.map(([l0, l1, n0, n1]) => `<rect class="dojo-mini__zone" x="${3 + l0 * cw + 1.5}" y="${3 + n0 * ch + 1.5}" width="${(l1 - l0 + 1) * cw - 3}" height="${(n1 - n0 + 1) * ch - 3}" rx="3"/>`).join('');
  const lines = edges.map(([x1, y1, x2, y2]) => `<line class="dojo-mini__edge" x1="${cx(x1)}" y1="${cy(y1)}" x2="${cx(x2)}" y2="${cy(y2)}"/>`).join('');
  const dots = nodes.map(([layer, lane, glyph]) => `<rect class="dojo-mini__node dojo-mini__node--${glyph === 'slot' ? 'slot' : GLYPH_CATEGORY[glyph] || 'actor'}" x="${cx(layer) - 6.5}" y="${cy(lane) - 4.5}" width="13" height="9" rx="2.5"/>`).join('');
  return `<svg class="dojo-mini" viewBox="0 0 ${layers * cw + 6} ${LANE_COUNT * ch + 6}" aria-hidden="true" focusable="false">${frames}${lines}${dots}</svg>`;
}

function currentExamId() {
  try {
    return deps.getExam?.()?.id || null;
  } catch {
    return null;
  }
}

function examCode(examId) {
  return String(examId || '').toUpperCase();
}

/** Where the picker starts: the first genre with something left to master for the selected exam. */
function startingGenre(progress, examId) {
  const next = DOJO_CATALOG.find((s) => s.exams.includes(examId) && (progress.scenarios[s.id]?.stars || 0) < 3);
  return next?.genre || GENRES[0];
}

function genresHtml(progress) {
  const buttons = GENRES.map((genre) => {
    const mine = DOJO_CATALOG.filter((s) => s.genre === genre);
    const mastered = mine.filter((s) => progress.scenarios[s.id]?.stars === 3).length;
    const label = genreLabel(genre);
    return `<button type="button" class="dojo-genre${mastered === mine.length ? ' is-mastered' : ''}" data-dojo-action="genre" data-genre="${genre}" aria-pressed="${genre === state.genre}" aria-label="${escapeHtml(`${label} ${mastered} / ${mine.length}`)}">${glyphSvg(GENRE_GLYPH[genre], 17)}<span>${escapeHtml(label)}</span><span class="dojo-genre__count">${mastered}/${mine.length}</span></button>`;
  }).join('');
  return `<div class="dojo-genres" role="group" aria-label="${escapeHtml(t('dojo.picker.genres'))}">${buttons}</div>`;
}

function cardHtml(scenario, { progress, examId, featured }) {
  const entry = progress.scenarios[scenario.id];
  const isToday = featured?.id === scenario.id;
  const exams = scenario.exams.map((id) => `<span class="dojo-chip${id === examId ? ' dojo-chip--match' : ''}">${escapeHtml(examCode(id))}${id === examId ? `<span class="dojo-sr">${escapeHtml(t('dojo.picker.related'))}</span>` : ''}</span>`).join('');
  return `
    <li class="dojo-card${isToday ? ' is-today' : ''}${entry?.stars === 3 ? ' is-mastered' : ''}">
      <button type="button" class="dojo-card__btn" data-dojo-action="pick-scenario" data-id="${escapeHtml(scenario.id)}">
        <span class="dojo-card__top">
          <span class="dojo-card__thumb">${miniDiagram(scenario.thumb)}</span>
          <span class="dojo-card__state">
            ${isToday ? `<span class="dojo-tag dojo-tag--today">${escapeHtml(t('dojo.picker.today'))}</span>` : ''}
            ${entry ? starsHtml(entry.stars, { size: 17 }) : `<span class="dojo-tag">${escapeHtml(t('dojo.picker.new'))}</span>`}
          </span>
        </span>
        <span class="dojo-card__title">${esc(scenario.title)}</span>
        <span class="dojo-card__brief">${esc(scenario.brief)}</span>
        <span class="dojo-card__chips">
          <span class="dojo-chip dojo-chip--level">${escapeHtml(levelLabel(scenario.level))}</span>
          ${exams}
        </span>
        <span class="dojo-card__foot">
          <span class="dojo-card__meta">${iconSvg(ICONS.book, 13)}<span>${escapeHtml(sourceLabel(scenario.source))}</span></span>
          <span class="dojo-card__cta">${escapeHtml(entry ? t('dojo.picker.replay') : t('dojo.picker.play'))}${iconSvg(ICONS.chevron, 15)}</span>
        </span>
      </button>
    </li>`;
}

/** How many cards of a genre are listed at first. */
const PICKER_PAGE = 4;

/**
 * The cards of a genre: those left to master first, and the selected exam's before others.
 * The order is fixed when the genre is first shown, so a card stays put after it is played.
 */
function genreList(genre, progress) {
  if (!state.lists[genre]) {
    const examId = currentExamId();
    const rank = (s) => {
      if (progress.scenarios[s.id]?.stars === 3) return 2;
      return s.exams.includes(examId) ? 0 : 1;
    };
    const ids = DOJO_CATALOG.filter((s) => s.genre === genre).sort((a, b) => rank(a) - rank(b)).map((s) => s.id);
    state.lists[genre] = { ids, all: ids.length <= PICKER_PAGE };
  }
  return state.lists[genre];
}

/** Back from a scenario further down the list (for example one opened by a link): show its card too. */
function revealPlayed() {
  const list = genreList(state.genre, loadDojoProgress());
  if (list.ids.indexOf(state.scenario?.id) >= PICKER_PAGE) list.all = true;
}

/** The genre buttons and the first few scenarios of the chosen genre, with a button for the rest. */
function pickerListHtml(progress) {
  const context = { progress, examId: currentExamId(), featured: getDojoOfTheDay(new Date()) };
  const { ids, all } = genreList(state.genre, progress);
  const shown = all ? ids : ids.slice(0, PICKER_PAGE);
  const cards = shown.map((id) => cardHtml(DOJO_CATALOG.find((s) => s.id === id), context)).join('');
  const more = all ? '' : `<button type="button" class="dojo-more" data-dojo-action="more">${escapeHtml(t('dojo.picker.more', { count: ids.length - shown.length }))}</button>`;
  return `${genresHtml(progress)}<ul class="dojo-cards">${cards}</ul>${more}`;
}

function showMore() {
  state.lists[state.genre].all = true;
  const list = $('.dojo-picker__list');
  list.innerHTML = pickerListHtml(loadDojoProgress());
  list.querySelectorAll('.dojo-card__btn')[PICKER_PAGE]?.focus({ preventScroll: true });
}

function showGenre(genre) {
  if (!GENRES.includes(genre)) return;
  state.genre = genre;
  $('.dojo-picker__list').innerHTML = pickerListHtml(loadDojoProgress());
  $(`.dojo-genre[data-genre="${genre}"]`)?.focus({ preventScroll: true });
}

function renderPicker({ error = '' } = {}) {
  openRequest += 1;
  state.view = 'picker';
  state.mode = 'design';
  stopRun();
  closeSheet({ restoreFocus: false });
  const progress = loadDojoProgress();
  const summary = summarizeDojo(progress);
  const featured = getDojoOfTheDay(new Date());
  const today = localDayString(new Date());
  const bonusDone = progress.day.date === today && progress.day.featuredDone;
  if (!state.genre) state.genre = startingGenre(progress, currentExamId());

  const hero = featured ? `
    <div class="dojo-hero">
      <div class="dojo-hero__text">
        <p class="dojo-hero__eyebrow">${escapeHtml(t('dojo.picker.today'))}</p>
        <p class="dojo-hero__title">${esc(featured.title)}</p>
        <p class="dojo-hero__bonus">${escapeHtml(bonusDone ? t('dojo.picker.todayDone') : t('dojo.picker.todayBonus', { xp: DOJO_XP.daily }))}</p>
      </div>
      <button type="button" class="dojo-btn dojo-btn--light" data-dojo-action="pick-scenario" data-id="${escapeHtml(featured.id)}">${iconSvg(ICONS.play, 16)}<span>${escapeHtml(t('dojo.picker.play'))}</span></button>
    </div>` : '';

  bodyEl.innerHTML = `
    <div class="dojo-picker">
      <div class="dojo-picker__intro">
        ${summary.played ? '' : `<p class="dojo-picker__lead">${escapeHtml(t('dojo.picker.lead'))}</p>`}
        <p class="dojo-picker__progress">${iconSvg(ICONS.star, 16, 'dojo-icon dojo-icon--star')}<span>${escapeHtml(t('dojo.picker.progress', { stars: summary.stars, max: summary.maxStars, mastered: summary.mastered, total: summary.total }))}</span></p>
      </div>
      ${error ? `<p class="dojo-picker__error">${iconSvg(ICONS.warn, 16)}<span>${escapeHtml(error)}</span></p>` : ''}
      ${hero}
      <div class="dojo-picker__list">${pickerListHtml(progress)}</div>
      <p class="dojo-note">${escapeHtml(t('dojo.picker.note'))}</p>
    </div>`;
  bodyEl.scrollTop = 0;
  setHeader();
  if (error) announce(error);
}

// ─── play view: design ───────────────────────────────────────

function metricRequirement(scenario, metric) {
  for (const req of scenario.requirements) {
    for (const check of [].concat(req.checks || req.check || [])) {
      if (check.metric === metric) return check;
    }
  }
  return null;
}

function requirementListHtml(statuses = {}) {
  const scenario = state.scenario;
  return scenario.requirements.map((req) => {
    const status = statuses[req.id] || 'pending';
    const icon = status === 'pass' ? iconSvg(ICONS.check, 14) : status === 'fail' ? iconSvg(ICONS.cross, 14) : iconSvg(ICONS.dot, 14);
    const label = status === 'pass' ? t('dojo.sim.pass') : status === 'fail' ? t('dojo.sim.fail') : '';
    return `<li class="dojo-req" data-req="${escapeHtml(req.id)}" data-status="${status}">
      <span class="dojo-req__icon">${icon}</span>
      <span class="dojo-req__text">${esc(req.text)}</span>
      <span class="dojo-req__pillar">${escapeHtml(pillarLabel(req.pillar))}</span>
      <span class="dojo-req__status">${escapeHtml(label)}</span>
    </li>`;
  }).join('');
}

function picksHtml() {
  const scenario = state.scenario;
  const options = resolveOptions(scenario, state.selections);
  return scenario.slots.map((slot) => {
    const option = options[slot.id];
    return `<li><button type="button" class="dojo-pick${option ? ' is-set' : ''}" data-dojo-action="open-slot" data-slot="${escapeHtml(slot.id)}">
      <span class="dojo-pick__slot">${esc(slot.label)}</span>
      <span class="dojo-pick__value">${option ? esc(option.name) : escapeHtml(t('dojo.play.unset'))}</span>
      ${iconSvg(ICONS.chevron, 14)}
    </button></li>`;
  }).join('');
}

function pips(value, max) {
  let html = '';
  for (let i = 1; i <= max; i += 1) html += `<i class="${i <= value ? 'is-on' : ''}"></i>`;
  return `<span class="dojo-pips" aria-hidden="true">${html}</span>`;
}

function designHudHtml() {
  const scenario = state.scenario;
  const missing = missingSlots(scenario, state.selections).length;
  const meter = (metric) => {
    const limit = metricRequirement(scenario, metric);
    if (!limit) return '';
    const { value } = sumMetric(scenario, state.selections, metric);
    const over = value > limit.max;
    return `<div class="dojo-meter${over ? ' is-over' : ''}" data-metric="${metric}">
      <span class="dojo-meter__label">${escapeHtml(metricLabel(metric))}</span>
      <span class="dojo-meter__value"><b>${value}</b><span> / ${limit.max}</span></span>
      <span class="dojo-meter__bar"><i style="width:${Math.min(100, (value / Math.max(1, limit.max)) * 100)}%"></i></span>
    </div>`;
  };
  const status = missing
    ? t('dojo.play.remaining', { count: missing })
    : t('dojo.play.ready');
  return `
    <div class="dojo-hud dojo-hud--design">
      <p class="dojo-hud__status${missing ? '' : ' is-ready'}" data-dojo-status>${iconSvg(missing ? ICONS.tap : ICONS.check, 18)}<span>${escapeHtml(status)}</span></p>
      ${meter('cost')}${meter('ops')}${meter('idleCost')}
    </div>`;
}

function designControlsHtml() {
  const ready = isComplete(state.scenario, state.selections);
  const any = Object.keys(state.selections).length > 0;
  return `
    <div class="dojo-controls dojo-controls--design">
      <button type="button" class="dojo-btn dojo-btn--ghost" data-dojo-action="reset"${any ? '' : ' disabled'}>${iconSvg(ICONS.reset, 16)}<span>${escapeHtml(t('dojo.play.reset'))}</span></button>
      <button type="button" class="dojo-btn dojo-btn--primary dojo-start${ready ? ' is-ready' : ''}" data-dojo-action="start"${ready ? '' : ' disabled'}>${iconSvg(ICONS.play, 16)}<span>${escapeHtml(t('dojo.play.start'))}</span></button>
    </div>`;
}

function renderPlay() {
  const scenario = state.scenario;
  state.view = 'play';
  state.mode = 'design';
  stopRun();
  bodyEl.innerHTML = `
    <div class="dojo-play" data-mode="design">
      <aside class="dojo-side">
        <section class="dojo-panel dojo-panel--brief">
          <h4 class="dojo-panel__title">${escapeHtml(t('dojo.play.brief'))}</h4>
          <p class="dojo-brief">${esc(scenario.brief)}</p>
        </section>
        <section class="dojo-panel dojo-panel--reqs">
          <h4 class="dojo-panel__title">${escapeHtml(t('dojo.play.requirements'))}</h4>
          <ul class="dojo-reqs">${requirementListHtml()}</ul>
        </section>
        <section class="dojo-panel dojo-panel--picks">
          <h4 class="dojo-panel__title">${escapeHtml(t('dojo.play.yourDesign'))}</h4>
          <ul class="dojo-picks">${picksHtml()}</ul>
        </section>
      </aside>
      <div class="dojo-main">
        <div class="dojo-hud-slot">${designHudHtml()}</div>
        <div class="dojo-banner" aria-hidden="true"></div>
        <div class="dojo-stage">
          <div class="dojo-stage__canvas"></div>
        </div>
        <div class="dojo-timeline-slot"></div>
        <div class="dojo-controls-slot">${designControlsHtml()}</div>
      </div>
    </div>`;
  bodyEl.scrollTop = 0;
  setHeader();
  observeStage();
  state.vertical = pickOrientation();
  mountDiagram();
}

function refreshDesign({ focusSlot = null } = {}) {
  if (state.view !== 'play' || state.mode !== 'design') return;
  mountDiagram();
  const hud = $('.dojo-hud-slot');
  if (hud) hud.innerHTML = designHudHtml();
  const controls = $('.dojo-controls-slot');
  if (controls) controls.innerHTML = designControlsHtml();
  const picks = $('.dojo-picks');
  if (picks) picks.innerHTML = picksHtml();
  if (focusSlot) {
    const node = diagram?.svg.querySelector(`.dojo-node[data-slot="${focusSlot}"][tabindex="0"]`);
    if (node) {
      node.classList.remove('is-pop');
      void node.getBoundingClientRect();
      diagram.svg.querySelectorAll(`.dojo-node[data-slot="${focusSlot}"]`).forEach((el) => el.classList.add('is-pop'));
      node.focus({ preventScroll: true });
    }
  }
}

function pickOrientation() {
  const stage = $('.dojo-stage');
  const scenario = state.scenario;
  if (!stage || !scenario) return false;
  const width = stage.clientWidth || window.innerWidth;
  return width < scenario.layers * 150;
}

function observeStage() {
  if (!resizeObserver) return;
  resizeObserver.disconnect();
  const stage = $('.dojo-stage');
  if (stage) resizeObserver.observe(stage);
}

function onStageResize() {
  if (!isModalOpen() || state.view !== 'play' || !state.scenario) return;
  const next = pickOrientation();
  if (next === state.vertical) return;
  state.vertical = next;
  if (state.mode === 'design') {
    mountDiagram();
  } else if (state.run) {
    // Keep the running simulation; just redraw it in the new orientation.
    mountDiagram();
    setupFxPools();
    applyDiagramView(state.run.currentView, { interactive: false });
  }
}

// ─── option sheet ────────────────────────────────────────────

function openSheet(slotId) {
  const scenario = state.scenario;
  const slot = scenario?.slots.find((s) => s.id === slotId);
  const sheet = $('.dojo-sheet');
  if (!slot || !sheet || state.mode !== 'design') return;
  state.sheetSlot = slotId;
  const chosen = state.selections[slotId];
  const options = shownOptions(scenario, slot).map((option) => {
    const selected = option.id === chosen;
    const cost = attrValue(option, 'cost');
    const ops = attrValue(option, 'ops');
    const category = GLYPH_CATEGORY[option.glyph] || 'none';
    return `<button type="button" role="radio" aria-checked="${selected ? 'true' : 'false'}" class="dojo-option${selected ? ' is-selected' : ''}" data-dojo-action="choose-option" data-option="${escapeHtml(option.id)}">
      <span class="dojo-option__glyph cat-${category}">${glyphSvg(option.glyph, 22)}</span>
      <span class="dojo-option__text">
        <span class="dojo-option__name">${esc(option.name)}${selected ? `<span class="dojo-option__picked">${escapeHtml(t('dojo.sheet.selected'))}</span>` : ''}</span>
        <span class="dojo-option__desc">${esc(option.desc)}</span>
        <span class="dojo-option__meta">
          <span class="dojo-option__pip"><span>${escapeHtml(t('dojo.sheet.cost'))}</span>${pips(cost, ATTRIBUTES.cost.max)}<span class="dojo-sr">${escapeHtml(t('dojo.sheet.pipsAria', { value: cost, max: ATTRIBUTES.cost.max }))}</span></span>
          <span class="dojo-option__pip"><span>${escapeHtml(t('dojo.sheet.ops'))}</span>${pips(ops, ATTRIBUTES.ops.max)}<span class="dojo-sr">${escapeHtml(t('dojo.sheet.pipsAria', { value: ops, max: ATTRIBUTES.ops.max }))}</span></span>
        </span>
      </span>
    </button>`;
  }).join('');
  sheet.innerHTML = `
    <div class="dojo-sheet__scrim" data-dojo-action="close-sheet"></div>
    <div class="dojo-sheet__panel" role="dialog" aria-labelledby="dojoSheetTitle">
      <div class="dojo-sheet__head">
        <div>
          <p class="dojo-sheet__eyebrow">${esc(slot.label)}</p>
          <h4 id="dojoSheetTitle" class="dojo-sheet__title">${esc(slot.ask)}</h4>
        </div>
        <button type="button" class="dojo-sheet__close" data-dojo-action="close-sheet" aria-label="${escapeHtml(t('dojo.sheet.close'))}">${iconSvg(ICONS.close, 18)}</button>
      </div>
      <div class="dojo-sheet__options" role="radiogroup" aria-labelledby="dojoSheetTitle">${options}</div>
    </div>`;
  sheet.hidden = false;
  diagram?.svg.querySelectorAll('.dojo-node.is-active').forEach((el) => el.classList.remove('is-active'));
  diagram?.svg.querySelectorAll(`.dojo-node[data-slot="${slotId}"]`).forEach((el) => el.classList.add('is-active'));
  const target = $('.dojo-option.is-selected', sheet) || $('.dojo-option', sheet);
  target?.focus({ preventScroll: true });
}

function closeSheet({ restoreFocus = true } = {}) {
  const sheet = $('.dojo-sheet');
  const slotId = state.sheetSlot;
  state.sheetSlot = null;
  if (!sheet || sheet.hidden) return;
  sheet.hidden = true;
  sheet.innerHTML = '';
  diagram?.svg.querySelectorAll('.dojo-node.is-active').forEach((el) => el.classList.remove('is-active'));
  if (restoreFocus && slotId) {
    diagram?.svg.querySelector(`.dojo-node[data-slot="${slotId}"][tabindex="0"]`)?.focus({ preventScroll: true });
  }
}

function chooseOption(optionId) {
  const slotId = state.sheetSlot;
  if (!slotId || !state.scenario) return;
  state.selections = { ...state.selections, [slotId]: optionId };
  state.drafts[state.scenario.id] = state.selections;
  closeSheet({ restoreFocus: false });
  refreshDesign({ focusSlot: slotId });
}

// ─── simulation runtime ──────────────────────────────────────

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hasHostileFlows(scenario) {
  return scenario.flows.some((f) => f.kind === 'hostile' && f.count !== false);
}

function simHudHtml() {
  const scenario = state.scenario;
  const hostile = hasHostileFlows(scenario);
  const gauges = (scenario.gauges || []).map((g) => `
    <div class="dojo-gauge" data-gauge="${escapeHtml(g.id)}">
      <span class="dojo-gauge__label">${esc(g.label)}</span>
      <span class="dojo-gauge__bar"><i></i></span>
    </div>`).join('');
  return `
    <div class="dojo-hud dojo-hud--sim">
      <div class="dojo-count dojo-count--ok"><span class="dojo-count__icon">${iconSvg(ICONS.check, 14)}</span><span class="dojo-count__label">${escapeHtml(t('dojo.sim.served'))}</span><b data-count="served">0</b></div>
      <div class="dojo-count dojo-count--bad"><span class="dojo-count__icon">${iconSvg(ICONS.cross, 14)}</span><span class="dojo-count__label">${escapeHtml(t('dojo.sim.failed'))}</span><b data-count="failed">0</b></div>
      ${hostile ? `
      <div class="dojo-count dojo-count--block"><span class="dojo-count__icon">${glyphSvg('shield', 14)}</span><span class="dojo-count__label">${escapeHtml(t('dojo.sim.blocked'))}</span><b data-count="blocked">0</b></div>
      <div class="dojo-count dojo-count--breach"><span class="dojo-count__icon">${iconSvg(ICONS.warn, 14)}</span><span class="dojo-count__label">${escapeHtml(t('dojo.sim.breached'))}</span><b data-count="breached">0</b></div>` : ''}
      <div class="dojo-latency" data-level="0">
        <span class="dojo-latency__label">${escapeHtml(t('dojo.sim.latency'))}</span>
        <span class="dojo-latency__bar"><i></i></span>
        <span class="dojo-latency__value" data-latency-text>${escapeHtml(latencyLabel(0))}</span>
      </div>
      ${gauges}
    </div>`;
}

function simControlsHtml() {
  const speeds = SPEEDS.map((s) => `<button type="button" class="dojo-speed${s === state.speed ? ' is-on' : ''}" data-dojo-action="speed" data-speed="${s}" aria-pressed="${s === state.speed ? 'true' : 'false'}" aria-label="${escapeHtml(t('dojo.sim.speedValue', { value: s }))}">${s}×</button>`).join('');
  return `
    <div class="dojo-controls dojo-controls--sim">
      <button type="button" class="dojo-btn dojo-btn--ghost dojo-pause" data-dojo-action="pause" aria-pressed="false" aria-label="${escapeHtml(t('dojo.sim.pause'))}">${iconSvg(ICONS.pause, 16)}<span>${escapeHtml(t('dojo.sim.pause'))}</span></button>
      <div class="dojo-speeds" role="group" aria-label="${escapeHtml(t('dojo.sim.speed'))}">${speeds}</div>
      <button type="button" class="dojo-btn dojo-btn--primary" data-dojo-action="skip">${iconSvg(ICONS.skip, 16)}<span>${escapeHtml(t('dojo.sim.skip'))}</span></button>
    </div>`;
}

function timelineHtml(run) {
  const total = run.total;
  const marks = run.segments.filter((s) => s.type === 'intro').map((seg) => {
    const event = state.scenario.events[seg.eventIndex];
    return `<span class="dojo-timeline__mark" data-event="${escapeHtml(event.id)}" style="left:${(seg.start / total) * 100}%">${iconSvg(EVENT_ICON_PATHS[event.icon] || EVENT_ICON_PATHS.outage, 13)}</span>`;
  }).join('');
  return `<div class="dojo-timeline" role="progressbar" aria-label="${escapeHtml(t('dojo.sim.timeline'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="dojo-timeline__fill"></span>${marks}</div>`;
}

function buildRun(result) {
  const scenario = state.scenario;
  const phases = result.phases;
  const segments = [];
  let clock = 0;
  const push = (seg) => {
    seg.start = clock;
    clock += seg.dur;
    seg.end = clock;
    segments.push(seg);
  };
  push({ type: 'phase', phaseIndex: 0, dur: phases[0].duration });
  scenario.events.forEach((event, eventIndex) => {
    const impact = phases.findIndex((p) => p.id === `${event.id}:impact`);
    const settled = phases.findIndex((p) => p.id === `${event.id}:settled`);
    push({ type: 'intro', phaseIndex: 0, eventIndex, dur: INTRO_SECONDS });
    push({ type: 'phase', phaseIndex: impact, eventIndex, step: 'impact', dur: phases[impact].duration });
    push({ type: 'phase', phaseIndex: settled, eventIndex, step: 'settled', dur: phases[settled].duration, last: true });
  });
  push({ type: 'outro', phaseIndex: 0, dur: OUTRO_SECONDS });

  // Cumulative counters at the start of each segment.
  const zero = () => ({ served: 0, failed: 0, blocked: 0, breached: 0 });
  let acc = zero();
  for (const seg of segments) {
    seg.before = { ...acc };
    seg.delta = zero();
    if (seg.type !== 'phase') continue;
    const phase = phases[seg.phaseIndex];
    for (const flow of scenario.flows) {
      if (flow.count === false) continue;
      const f = phase.flows[flow.id];
      if (flow.kind === 'hostile') {
        seg.delta.blocked += f.good;
        seg.delta.breached += f.bad;
      } else {
        seg.delta.served += f.good;
        seg.delta.failed += f.bad;
      }
    }
    acc = {
      served: acc.served + seg.delta.served,
      failed: acc.failed + seg.delta.failed,
      blocked: acc.blocked + seg.delta.blocked,
      breached: acc.breached + seg.delta.breached,
    };
  }

  return {
    result,
    segments,
    total: clock,
    t: 0,
    segIndex: -1,
    paused: false,
    done: false,
    raf: 0,
    last: 0,
    boost: speedBoost(),
    statuses: {},
    rng: mulberry32(hashString(scenario.id)),
    spawn: {},
    counters: {},
    currentView: null,
    shown: {},
    vertical: state.vertical,
  };
}

function setupFxPools() {
  if (!diagram) return;
  const pg = $('.dojo-fx__particles', diagram.fx);
  const bg = $('.dojo-fx__bursts', diagram.fx);
  let html = '';
  for (let i = 0; i < PARTICLE_POOL; i += 1) html += '<circle class="dojo-p" r="4" visibility="hidden"/>';
  pg.innerHTML = html;
  html = '';
  for (let i = 0; i < BURST_POOL; i += 1) html += '<circle class="dojo-burst" r="1" visibility="hidden"/>';
  bg.innerHTML = html;
  diagram.particles = [...pg.children].map((el) => ({ el, active: false }));
  diagram.bursts = [...bg.children].map((el) => ({ el, active: false }));
}

function startSimulation() {
  const scenario = state.scenario;
  if (!scenario || !isComplete(scenario, state.selections)) return;
  closeSheet({ restoreFocus: false });
  const result = simulate(scenario, state.selections);
  if (!result.complete) return;
  state.result = result;
  trackEvent('dojo_run', { scenario_id: scenario.id });

  if (prefersReducedMotion()) {
    // No animation: go straight to the outcome.
    finishRun({ animated: false });
    return;
  }

  state.mode = 'sim';
  const play = $('.dojo-play');
  if (play) play.setAttribute('data-mode', 'sim');
  const run = buildRun(result);
  state.run = run;
  $('.dojo-hud-slot').innerHTML = simHudHtml();
  $('.dojo-controls-slot').innerHTML = simControlsHtml();
  $('.dojo-timeline-slot').innerHTML = timelineHtml(run);
  $('.dojo-reqs').innerHTML = requirementListHtml();
  setBanner(null);
  mountDiagram();
  setupFxPools();
  run.currentView = result.phases[0];
  applyDiagramView(run.currentView, { interactive: false });
  $('[data-dojo-action="pause"]')?.focus({ preventScroll: true });
  announce(t('dojo.sim.baseline'));
  run.last = performance.now();
  run.raf = requestAnimationFrame(tick);
}

function stopRun() {
  const run = state.run;
  if (!run) return;
  cancelAnimationFrame(run.raf);
  state.run = null;
}

/** The strip above the diagram: the current event, or a calm "normal operation" note. */
function setBanner(event) {
  const banner = $('.dojo-banner');
  if (!banner) return;
  if (!event) {
    banner.className = 'dojo-banner is-calm';
    banner.innerHTML = `<span class="dojo-banner__icon">${iconSvg(ICONS.calm, 20)}</span><span class="dojo-banner__text"><b>${escapeHtml(t('dojo.sim.calmTitle'))}</b><span>${escapeHtml(t('dojo.sim.calmDesc'))}</span></span>`;
    return;
  }
  banner.className = 'dojo-banner';
  // Restart the entrance animation for every event.
  void banner.offsetWidth;
  banner.className = 'dojo-banner is-event';
  banner.setAttribute('data-event', event.id);
  banner.innerHTML = `<span class="dojo-banner__icon">${iconSvg(EVENT_ICON_PATHS[event.icon] || EVENT_ICON_PATHS.outage, 20)}</span><span class="dojo-banner__text"><b>${esc(event.title)}</b><span>${esc(event.desc)}</span></span><span class="dojo-banner__step" hidden></span>`;
}

function enterSegment(run, index) {
  const seg = run.segments[index];
  const scenario = state.scenario;
  const phases = run.result.phases;
  run.segIndex = index;
  if (seg.type === 'intro') {
    const event = scenario.events[seg.eventIndex];
    run.currentView = phases[0];
    applyDiagramView(run.currentView, { interactive: false });
    setBanner(event);
    for (const zoneId of event.zoneDown || []) {
      diagram?.svg.querySelector(`.dojo-zone[data-zone="${zoneId}"]`)?.setAttribute('data-state', 'warning');
    }
    $(`.dojo-timeline__mark[data-event="${event.id}"]`)?.classList.add('is-on');
    announce(t('dojo.sim.eventAnnounce', { title: tx(event.title) }));
    return;
  }
  if (seg.type === 'phase') {
    const phase = phases[seg.phaseIndex];
    run.currentView = phase;
    applyDiagramView(phase, { interactive: false, flash: true });
    const step = $('.dojo-banner__step');
    if (step && seg.step) {
      const label = seg.step === 'impact' ? t('dojo.sim.stepImpact') : t('dojo.sim.stepSettled');
      step.hidden = false;
      step.setAttribute('data-step', seg.step);
      step.textContent = phase.clock ? `${label}・${tx(phase.clock)}` : label;
    }
    updateGauges(phase);
    return;
  }
  // outro: back to normal operation
  run.currentView = phases[0];
  applyDiagramView(run.currentView, { interactive: false });
  setBanner(null);
  updateGauges(phases[0]);
}

function leaveSegment(run, index) {
  const seg = run.segments[index];
  if (seg.type !== 'phase' || !seg.last) return;
  const event = state.scenario.events[seg.eventIndex];
  markRequirements(run, (req) => req.provenBy === event.id);
}

function markRequirements(run, predicate) {
  for (const req of run.result.requirements) {
    if (run.statuses[req.id] || !predicate(req)) continue;
    run.statuses[req.id] = req.passed ? 'pass' : 'fail';
    const el = $(`.dojo-req[data-req="${req.id}"]`);
    if (el) {
      el.setAttribute('data-status', run.statuses[req.id]);
      const icon = $('.dojo-req__icon', el);
      if (icon) icon.innerHTML = iconSvg(req.passed ? ICONS.check : ICONS.cross, 14);
      const status = $('.dojo-req__status', el);
      if (status) status.textContent = req.passed ? t('dojo.sim.pass') : t('dojo.sim.fail');
    }
    announce(t(req.passed ? 'dojo.sim.reqPass' : 'dojo.sim.reqFail', { text: tx(req.text) }));
  }
}

function updateGauges(phase) {
  const latency = $('.dojo-latency');
  if (latency) {
    latency.setAttribute('data-level', String(phase.latency));
    const text = $('[data-latency-text]', latency);
    if (text) text.textContent = latencyLabel(phase.latency);
  }
  for (const gauge of state.scenario.gauges || []) {
    const el = $(`.dojo-gauge[data-gauge="${gauge.id}"]`);
    if (!el) continue;
    const value = Math.max(0, Math.min(1, phase.gauges?.[gauge.id] ?? 0));
    el.style.setProperty('--v', String(value));
    el.setAttribute('data-level', value > 0.66 ? 'high' : value > 0.33 ? 'mid' : 'low');
  }
}

function updateCounters(run) {
  const seg = run.segments[run.segIndex];
  if (!seg) return;
  const progress = seg.type === 'phase' ? Math.min(1, Math.max(0, (run.t - seg.start) / seg.dur)) : 0;
  for (const key of ['served', 'failed', 'blocked', 'breached']) {
    const value = Math.round(seg.before[key] + seg.delta[key] * progress);
    if (run.shown[key] === value) continue;
    run.shown[key] = value;
    const el = $(`[data-count="${key}"]`);
    if (el) el.textContent = fmt(value);
  }
  const pct = Math.min(100, (run.t / run.total) * 100);
  const fill = $('.dojo-timeline__fill');
  if (fill) fill.style.width = `${pct}%`;
  const bar = $('.dojo-timeline');
  if (bar) bar.setAttribute('aria-valuenow', String(Math.round(pct)));
}

// particles ----------------------------------------------------

function particleRate(load, vertical) {
  if (load <= 0) return 0;
  const base = vertical ? 3.4 : 5;
  return load < 1 ? base * load : base * (1 + 1.15 * Math.log2(load));
}

function planRoute(run, flow, flowPhase) {
  const nodes = [];
  let fate = flow.kind === 'hostile' ? 'breach' : 'served';
  for (const stage of flowPhase.stages) {
    const stopped = run.rng() >= stage.pass;
    if (stopped) {
      const pool = stage.stopNodes.length ? stage.stopNodes : stage.serving;
      if (!pool.length) break;
      nodes.push(pool[Math.floor(run.rng() * pool.length)]);
      fate = stage.stop || 'fail';
      if (stage.sink) nodes.push(stage.sink);
      break;
    }
    if (!stage.serving.length) break;
    const key = `${flow.id}|${stage.members.join(',')}`;
    const turn = (run.counters[key] = (run.counters[key] || 0) + 1);
    nodes.push(stage.serving[turn % stage.serving.length]);
  }
  return { nodes, fate };
}

function spawnParticle(run, flow, flowPhase) {
  const slot = diagram.particles.find((p) => !p.active);
  if (!slot) return;
  const { nodes, fate } = planRoute(run, flow, flowPhase);
  if (nodes.length < 2) return;
  const segs = [];
  for (let i = 0; i < nodes.length - 1; i += 1) {
    const geom = edgeGeometry(diagram.layout, nodes[i], nodes[i + 1]);
    if (!geom) return;
    segs.push(geom);
  }
  slot.active = true;
  slot.nodes = nodes;
  slot.segs = segs;
  slot.seg = 0;
  slot.u = 0;
  slot.wait = 0;
  slot.fate = fate;
  slot.hostile = flow.kind === 'hostile';
  slot.speed = (diagram.layout.vertical ? 190 : 250) * (0.9 + run.rng() * 0.25);
  slot.el.setAttribute('class', `dojo-p${slot.hostile ? ' dojo-p--hostile' : ''}`);
  slot.el.setAttribute('visibility', 'visible');
  const p = segs[0].p0;
  slot.el.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
}

function burstAt(point, kind) {
  const slot = diagram.bursts.find((b) => !b.active);
  if (!slot) return;
  slot.active = true;
  slot.age = 0;
  slot.life = kind === 'served' || kind === 'hit' || kind === 'queue' ? 0.32 : 0.55;
  slot.x = point.x;
  slot.y = point.y;
  slot.max = kind === 'breach' ? 20 : kind === 'served' || kind === 'hit' || kind === 'queue' ? 9 : 14;
  slot.el.setAttribute('class', `dojo-burst dojo-burst--${kind}`);
  slot.el.setAttribute('cx', point.x.toFixed(1));
  slot.el.setAttribute('cy', point.y.toFixed(1));
  slot.el.setAttribute('visibility', 'visible');
}

function endParticle(p, kind, point) {
  p.active = false;
  p.el.setAttribute('visibility', 'hidden');
  if (kind) burstAt(point, kind);
}

function stepParticles(run, dt) {
  const view = run.currentView;
  const seg = run.segments[run.segIndex];
  // spawn
  if (seg && run.boost <= 6) {
    for (const flow of state.scenario.flows) {
      const flowPhase = view.flows[flow.id];
      const rate = particleRate(flowPhase.load, diagram.layout.vertical);
      if (rate <= 0) continue;
      run.spawn[flow.id] = (run.spawn[flow.id] || 0) + rate * dt;
      let guard = 0;
      while (run.spawn[flow.id] >= 1 && guard < 6) {
        run.spawn[flow.id] -= 1;
        guard += 1;
        spawnParticle(run, flow, flowPhase);
      }
      if (run.spawn[flow.id] > 3) run.spawn[flow.id] = 3;
    }
  }
  // move
  for (const p of diagram.particles) {
    if (!p.active) continue;
    if (p.wait > 0) {
      p.wait -= dt;
      if (p.wait > 0) continue;
      p.el.setAttribute('visibility', 'visible');
    }
    const geom = p.segs[p.seg];
    p.u += (p.speed * dt) / geom.length;
    if (p.u < 1) {
      const pt = bezierPoint(geom, p.u);
      p.el.setAttribute('transform', `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
      continue;
    }
    // arrived at the next node
    const arrivedAt = p.nodes[p.seg + 1];
    const lastSeg = p.seg === p.segs.length - 1;
    if (!lastSeg && view.states[arrivedAt] === 'down') {
      endParticle(p, 'fail', geom.p1);
      continue;
    }
    if (lastSeg) {
      endParticle(p, p.fate, geom.p1);
      continue;
    }
    p.seg += 1;
    p.u = 0;
    p.wait = 0.07;
    p.el.setAttribute('visibility', 'hidden');
    const start = p.segs[p.seg].p0;
    p.el.setAttribute('transform', `translate(${start.x.toFixed(1)} ${start.y.toFixed(1)})`);
  }
  // bursts
  for (const b of diagram.bursts) {
    if (!b.active) continue;
    b.age += dt;
    const k = b.age / b.life;
    if (k >= 1) {
      b.active = false;
      b.el.setAttribute('visibility', 'hidden');
      continue;
    }
    b.el.setAttribute('r', (2 + (b.max - 2) * k).toFixed(1));
    b.el.style.opacity = String(1 - k);
  }
}

function tick(now) {
  const run = state.run;
  if (!run) return;
  if (!isModalOpen()) {
    stopRun();
    return;
  }
  const real = Math.min(0.05, Math.max(0, (now - run.last) / 1000));
  run.last = now;
  if (!run.paused) {
    const dt = real * state.speed * run.boost;
    run.t += dt;
    if (run.segIndex === -1) enterSegment(run, 0);
    while (run.segIndex < run.segments.length - 1 && run.t >= run.segments[run.segIndex].end) {
      leaveSegment(run, run.segIndex);
      enterSegment(run, run.segIndex + 1);
    }
    if (run.t >= run.total) run.done = true;
    if (diagram) stepParticles(run, dt);
    updateCounters(run);
  }
  if (run.done) {
    finishRun({ animated: true });
    return;
  }
  run.raf = requestAnimationFrame(tick);
}

function togglePause() {
  const run = state.run;
  if (!run) return;
  run.paused = !run.paused;
  run.last = performance.now();
  const btn = $('.dojo-pause');
  if (btn) {
    const label = run.paused ? t('dojo.sim.resume') : t('dojo.sim.pause');
    btn.setAttribute('aria-pressed', run.paused ? 'true' : 'false');
    btn.setAttribute('aria-label', label);
    btn.innerHTML = `${iconSvg(run.paused ? ICONS.play : ICONS.pause, 16)}<span>${escapeHtml(label)}</span>`;
  }
  $('.dojo-stage')?.classList.toggle('is-paused', run.paused);
}

function setSpeed(value) {
  if (!SPEEDS.includes(value)) return;
  state.speed = value;
  modal.querySelectorAll('.dojo-speed').forEach((btn) => {
    const on = Number(btn.getAttribute('data-speed')) === value;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

// ─── finishing a run & debrief ───────────────────────────────

function finishRun({ animated }) {
  const scenario = state.scenario;
  const result = state.result;
  stopRun();
  if (!scenario || !result) return;
  const featured = getDojoOfTheDay(new Date());
  const { reward } = recordDojoRun({
    scenarioId: scenario.id,
    stars: result.stars,
    score: result.score,
    selections: result.selections,
    featuredId: featured?.id || null,
    now: new Date(),
  });
  state.reward = reward;
  if (reward.xp > 0) {
    const xpResult = addXp({ amount: reward.xp, reason: 'dojo' });
    try {
      deps.onXp?.(xpResult);
    } catch (err) {
      console.warn('[dojo] onXp failed:', err);
    }
  }
  trackEvent('dojo_complete', { scenario_id: scenario.id, stars: result.stars });
  // Other features (the daily routine) count a finished run as practice.
  try {
    window.dispatchEvent(new CustomEvent('asn:dojo-complete', { detail: { scenarioId: scenario.id, stars: result.stars } }));
  } catch {
    /* no listener, or CustomEvent unavailable */
  }
  state.modelOpen = false;
  renderDebrief({ animated });
  renderEntry();
  if (animated && result.stars === 3 && reward.newStars > 0) {
    try {
      deps.celebrate?.();
    } catch {
      /* decorative */
    }
  }
}

function rewardLines(reward) {
  const parts = [];
  if (reward.firstClear) parts.push(`${t('dojo.debrief.xpFirst')} +${DOJO_XP.firstClear}`);
  if (reward.newStars > 0) parts.push(`${t('dojo.debrief.xpStars', { count: reward.newStars })} +${reward.newStars * DOJO_XP.perStar}`);
  if (reward.daily) parts.push(`${t('dojo.debrief.xpDaily')} +${DOJO_XP.daily}`);
  if (reward.replay) parts.push(`${t('dojo.debrief.xpReplay')} +${DOJO_XP.replay}`);
  return parts;
}

function headline(result) {
  const failed = result.requirements.filter((r) => !r.passed).length;
  if (failed === 0) return t('dojo.debrief.head3');
  if (failed === 1) return t('dojo.debrief.head2');
  return t('dojo.debrief.head1', { count: failed });
}

function detailLine(detail) {
  if (detail.kind !== 'metric') return '';
  return t('dojo.debrief.metric', { label: metricLabel(detail.metric), value: detail.value, max: detail.max });
}

function nextScenarioId() {
  const progress = loadDojoProgress();
  const index = DOJO_CATALOG.findIndex((s) => s.id === state.scenario?.id);
  const order = [...DOJO_CATALOG.slice(index + 1), ...DOJO_CATALOG.slice(0, Math.max(0, index))];
  const fresh = order.find((s) => !progress.scenarios[s.id]);
  const improvable = order.find((s) => (progress.scenarios[s.id]?.stars || 0) < 3);
  return (fresh || improvable || order[0] || null)?.id || null;
}

function sameSelections(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const key of keys) if (a?.[key] !== b?.[key]) return false;
  return true;
}

function modelHtml() {
  const scenario = state.scenario;
  const result = state.result;
  const isModel = sameSelections(result.selections, scenario.solution);
  const note = isModel
    ? t('dojo.debrief.modelSame')
    : result.stars === 3 ? t('dojo.debrief.modelOther') : t('dojo.debrief.modelNote');
  if (!state.modelOpen) {
    return `<button type="button" class="dojo-btn dojo-btn--ghost" data-dojo-action="toggle-model" aria-expanded="false">${iconSvg(ICONS.bulb, 16)}<span>${escapeHtml(t('dojo.debrief.showModel'))}</span></button>`;
  }
  const rows = scenario.slots.map((slot) => {
    const option = slot.options.find((o) => o.id === scenario.solution[slot.id]);
    const mine = result.selections[slot.id] === option.id;
    return `<li class="dojo-model__row${mine ? ' is-match' : ''}">
      <span class="dojo-model__slot">${esc(slot.label)}</span>
      <span class="dojo-model__option">${glyphSvg(option.glyph, 16)}<span>${esc(option.name)}</span></span>
      <span class="dojo-model__mark">${mine ? iconSvg(ICONS.check, 14) : ''}</span>
    </li>`;
  }).join('');
  return `
    <div class="dojo-model">
      <p class="dojo-model__note">${escapeHtml(note)}</p>
      <ul class="dojo-model__list">${rows}</ul>
      <div class="dojo-model__actions">
        ${isModel ? '' : `<button type="button" class="dojo-btn dojo-btn--primary" data-dojo-action="apply-model">${iconSvg(ICONS.play, 15)}<span>${escapeHtml(t('dojo.debrief.applyModel'))}</span></button>`}
        <button type="button" class="dojo-btn dojo-btn--ghost" data-dojo-action="toggle-model" aria-expanded="true"><span>${escapeHtml(t('dojo.debrief.hideModel'))}</span></button>
      </div>
    </div>`;
}

function renderDebrief({ animated = false } = {}) {
  const scenario = state.scenario;
  const result = state.result;
  const reward = state.reward || { xp: 0 };
  state.view = 'debrief';
  state.mode = 'design';
  closeSheet({ restoreFocus: false });
  const hostile = hasHostileFlows(scenario);
  const options = resolveOptions(scenario, result.selections);

  const pillars = Object.entries(result.pillars).map(([pillar, value]) => `
    <li class="dojo-pillar" data-level="${value >= 100 ? 'full' : value >= 60 ? 'mid' : 'low'}">
      <span class="dojo-pillar__name">${escapeHtml(pillarLabel(pillar))}</span>
      <span class="dojo-pillar__bar" role="img" aria-label="${escapeHtml(pillarLabel(pillar))} ${value}"><i style="--w:${value}%"></i></span>
      <span class="dojo-pillar__value">${value}</span>
    </li>`).join('');

  const events = scenario.events.map((event) => {
    const e = result.events.find((x) => x.id === event.id);
    const counts = [
      `${t('dojo.sim.served')} ${fmt(e.served)}`,
      `${t('dojo.sim.failed')} ${fmt(e.failed)}`,
    ];
    if (hostile && e.hostile > 0) counts.push(`${t('dojo.sim.blocked')} ${fmt(e.blocked)}`, `${t('dojo.sim.breached')} ${fmt(e.breached)}`);
    return `<li class="dojo-event" data-outcome="${e.outcome}">
      <span class="dojo-event__icon">${iconSvg(EVENT_ICON_PATHS[event.icon] || EVENT_ICON_PATHS.outage, 16)}</span>
      <span class="dojo-event__text"><b>${esc(event.title)}</b><span>${escapeHtml(counts.join(' ・ '))}</span></span>
      <span class="dojo-verdict dojo-verdict--${e.outcome}">${escapeHtml(verdictLabel(e.outcome))}</span>
    </li>`;
  }).join('');

  const requirements = result.requirements.map((req) => {
    const metric = req.details.map(detailLine).filter(Boolean).join(' ');
    return `<li class="dojo-result-req" data-status="${req.passed ? 'pass' : 'fail'}" data-req="${escapeHtml(req.id)}">
      <span class="dojo-result-req__icon">${iconSvg(req.passed ? ICONS.check : ICONS.cross, 15)}</span>
      <div class="dojo-result-req__body">
        <p class="dojo-result-req__text">${esc(req.text)}</p>
        <p class="dojo-result-req__why">${esc(req.summary)}${metric ? ` <span class="dojo-result-req__metric">${escapeHtml(metric)}</span>` : ''}</p>
      </div>
    </li>`;
  }).join('');

  const components = scenario.slots.map((slot) => {
    const option = options[slot.id];
    const mine = result.findings.filter((f) => f.slotId === slot.id);
    const worst = mine.some((f) => f.verdict === 'bad') ? 'bad' : mine.some((f) => f.verdict === 'warn') ? 'warn' : 'good';
    const items = mine.map((finding) => {
      const event = scenario.events.find((e) => e.id === finding.eventId);
      return `<li class="dojo-why" data-verdict="${finding.verdict}">
        <span class="dojo-verdict dojo-verdict--${finding.verdict}">${escapeHtml(verdictLabel(finding.verdict))}</span>
        <div><p class="dojo-why__event">${event ? esc(event.title) : ''}</p><p class="dojo-why__text">${esc(finding.why)}</p></div>
      </li>`;
    }).join('');
    const category = GLYPH_CATEGORY[option.glyph] || 'none';
    return `<li class="dojo-component" data-verdict="${worst}">
      <div class="dojo-component__head">
        <span class="dojo-component__glyph cat-${category}">${glyphSvg(option.glyph, 20)}</span>
        <div class="dojo-component__titles">
          <p class="dojo-component__slot">${esc(slot.label)}</p>
          <p class="dojo-component__option">${esc(option.name)}</p>
        </div>
        <span class="dojo-component__meta">${escapeHtml(t('dojo.sheet.cost'))} ${attrValue(option, 'cost')}・${escapeHtml(t('dojo.sheet.ops'))} ${attrValue(option, 'ops')}</span>
      </div>
      ${items ? `<ul class="dojo-whys">${items}</ul>` : ''}
    </li>`;
  }).join('');

  const learnMore = scenario.learnMore.map((link) => `
    <li><a class="dojo-link-out" href="${escapeHtml(tx(link.url))}" target="_blank" rel="noopener noreferrer" data-xp-link>${iconSvg(ICONS.book, 15)}<span>${esc(link.title)}</span>${iconSvg(ICONS.external, 13)}</a></li>`).join('');

  const xpLines = rewardLines(reward);
  const xpBlock = reward.xp > 0
    ? `<div class="dojo-xp"><b>${escapeHtml(t('dojo.debrief.xp', { xp: reward.xp }))}</b><span>${escapeHtml(xpLines.join(' ・ '))}</span></div>`
    : `<div class="dojo-xp dojo-xp--none"><span>${escapeHtml(t('dojo.debrief.xpNone', { count: DOJO_XP.replayRunsPerDay }))}</span></div>`;
  const transient = result.stars === 3 && result.totals.failed > 0
    ? `<p class="dojo-debrief__transient">${escapeHtml(t('dojo.debrief.transient', { failed: fmt(result.totals.failed) }))}</p>` : '';
  const next = nextScenarioId();
  const mascotUrl = typeof deps.mascot === 'function' ? deps.mascot(result.stars === 3 ? 'happy' : result.stars === 2 ? 'cheer' : 'think') : null;

  bodyEl.innerHTML = `
    <div class="dojo-debrief${animated ? ' is-animated' : ''}" data-stars="${result.stars}" data-static="${animated ? 'false' : 'true'}">
      <section class="dojo-score">
        <div class="dojo-score__main">
          ${mascotUrl ? `<img class="dojo-score__mascot" src="${escapeHtml(mascotUrl)}" alt="" width="72" height="72">` : ''}
          <div class="dojo-score__stars">${starsHtml(result.stars, { size: 46, animate: animated })}</div>
          <h4 class="dojo-score__headline" tabindex="-1">${escapeHtml(headline(result))}</h4>
          ${reward.bestStars > reward.previousStars && reward.previousStars > 0 ? `<span class="dojo-tag dojo-tag--best">${escapeHtml(t('dojo.debrief.newBest'))}</span>` : ''}
          ${xpBlock}
          ${transient}
        </div>
        <div class="dojo-score__side">
          <h5 class="dojo-section-title">${escapeHtml(t('dojo.debrief.pillars'))}</h5>
          <ul class="dojo-pillars">${pillars}</ul>
          <div class="dojo-totals">
            <span class="dojo-totals__item dojo-totals__item--ok">${escapeHtml(t('dojo.sim.served'))} <b data-total="served">${fmt(result.totals.served)}</b></span>
            <span class="dojo-totals__item dojo-totals__item--bad">${escapeHtml(t('dojo.sim.failed'))} <b data-total="failed">${fmt(result.totals.failed)}</b></span>
            ${hostile ? `<span class="dojo-totals__item dojo-totals__item--block">${escapeHtml(t('dojo.sim.blocked'))} <b data-total="blocked">${fmt(result.totals.blocked)}</b></span><span class="dojo-totals__item dojo-totals__item--bad">${escapeHtml(t('dojo.sim.breached'))} <b data-total="breached">${fmt(result.totals.breached)}</b></span>` : ''}
          </div>
        </div>
      </section>
      <div class="dojo-debrief__actions">
        <button type="button" class="dojo-btn dojo-btn--primary" data-dojo-action="retry">${iconSvg(ICONS.reset, 16)}<span>${escapeHtml(t('dojo.debrief.retry'))}</span></button>
        ${next ? `<button type="button" class="dojo-btn dojo-btn--secondary" data-dojo-action="next" data-id="${escapeHtml(next)}"><span>${escapeHtml(t('dojo.debrief.next'))}</span>${iconSvg(ICONS.chevron, 15)}</button>` : ''}
        ${result.stars === 3 ? `<button type="button" class="dojo-btn dojo-btn--share" data-dojo-action="share">${iconSvg(ICONS.share, 16)}<span>${escapeHtml(t('dojo.debrief.share'))}</span></button>` : ''}
        <button type="button" class="dojo-btn dojo-btn--ghost" data-dojo-action="list"><span>${escapeHtml(t('dojo.debrief.list'))}</span></button>
      </div>
      <div class="dojo-debrief__grid">
        <section class="dojo-block">
          <h5 class="dojo-section-title">${escapeHtml(t('dojo.debrief.requirements'))}</h5>
          <ul class="dojo-result-reqs">${requirements}</ul>
          <h5 class="dojo-section-title">${escapeHtml(t('dojo.debrief.events'))}</h5>
          <ul class="dojo-events">${events}</ul>
        </section>
        <section class="dojo-block">
          <h5 class="dojo-section-title">${escapeHtml(t('dojo.debrief.components'))}</h5>
          <ul class="dojo-components">${components}</ul>
        </section>
      </div>
      <section class="dojo-block dojo-block--model">
        <h5 class="dojo-section-title">${escapeHtml(t('dojo.debrief.model'))}</h5>
        <div class="dojo-model-slot">${modelHtml()}</div>
      </section>
      <section class="dojo-block dojo-block--source">
        <h5 class="dojo-section-title">${escapeHtml(t('dojo.debrief.source'))}</h5>
        <p class="dojo-source__site"><span class="dojo-tag">${escapeHtml(sourceLabel(scenario.source.kind))}</span><span>${esc(scenario.source.site)}</span></p>
        <a class="dojo-link-out" href="${escapeHtml(tx(scenario.source.url))}" target="_blank" rel="noopener noreferrer" data-xp-link>${iconSvg(ICONS.book, 15)}<span>${esc(scenario.source.title)}</span>${iconSvg(ICONS.external, 13)}</a>
        <p class="dojo-source__note">${esc(scenario.source.note)}</p>
      </section>
      <section class="dojo-block">
        <h5 class="dojo-section-title">${escapeHtml(t('dojo.debrief.learnMore'))}</h5>
        <ul class="dojo-links-out">${learnMore}</ul>
        <p class="dojo-note">${escapeHtml(t('dojo.picker.note'))}</p>
      </section>
    </div>`;
  const mascot = $('.dojo-score__mascot');
  if (mascot) mascot.addEventListener('error', () => mascot.remove(), { once: true });
  bodyEl.scrollTop = 0;
  setHeader();
  announce(`${t('dojo.debrief.stars', { stars: result.stars })} ${headline(result)}`);
  $('.dojo-score__headline')?.focus({ preventScroll: true });
}

function shareResult() {
  const scenario = state.scenario;
  const result = state.result;
  if (!scenario || !result) return;
  window.dispatchEvent(new CustomEvent('asn:share-request', {
    detail: { type: 'result', data: { kind: 'dojo', scenarioTitle: tx(scenario.title), stars: result.stars } },
  }));
}

// ─── navigation ──────────────────────────────────────────────

const isKnownScenario = (id) => DOJO_CATALOG.some((s) => s.id === id);
const loadedScenarios = new Map();

async function loadScenario(id) {
  if (!loadedScenarios.has(id)) loadedScenarios.set(id, (await import(`./data/dojo/${id}.js`)).scenario);
  return loadedScenarios.get(id);
}

/** Load a scenario of the catalogue (once) and show it, unless something else was opened meanwhile. */
async function openScenario(id) {
  if (!isKnownScenario(id)) {
    renderPicker();
    return;
  }
  openRequest += 1;
  const request = openRequest;
  // Usually there within an instant: only a slow connection sees the note.
  const note = window.setTimeout(() => {
    if (request === openRequest) announce(t('dojo.picker.loading'));
    if (request === openRequest && !bodyEl.firstElementChild) bodyEl.innerHTML = `<p class="dojo-loading">${escapeHtml(t('dojo.picker.loading'))}</p>`;
  }, 250);
  bodyEl.setAttribute('aria-busy', 'true');
  let scenario = null;
  try {
    scenario = await loadScenario(id);
  } catch (err) {
    console.warn('[dojo] scenario failed to load:', err);
  }
  window.clearTimeout(note);
  if (request !== openRequest || !isModalOpen()) return;
  bodyEl.removeAttribute('aria-busy');
  if (scenario) showScenario(scenario);
  else renderPicker({ error: t('dojo.picker.loadError') });
  focusTitle();
}

function showScenario(scenario, { selections } = {}) {
  const { id } = scenario;
  state.scenario = scenario;
  state.genre = scenario.genre; // the list goes back to where the learner was
  const draft = selections || state.drafts[id] || {};
  // Drop anything that no longer matches the scenario data.
  const valid = {};
  const options = resolveOptions(scenario, draft);
  for (const slot of scenario.slots) if (options[slot.id]) valid[slot.id] = options[slot.id].id;
  state.selections = valid;
  state.drafts[id] = valid;
  state.result = null;
  state.reward = null;
  renderPlay();
}

function onModalClick(event) {
  const node = event.target.closest?.('.dojo-node.is-slot');
  if (node && state.view === 'play' && state.mode === 'design') {
    openSheet(node.getAttribute('data-slot'));
    return;
  }
  const el = event.target.closest?.('[data-dojo-action]');
  if (!el || el.disabled) return;
  const action = el.getAttribute('data-dojo-action');
  switch (action) {
    case 'pick-scenario':
    case 'next':
      openScenario(el.getAttribute('data-id'));
      break;
    case 'genre':
      showGenre(el.getAttribute('data-genre'));
      break;
    case 'more':
      showMore();
      break;
    case 'back':
    case 'list':
      revealPlayed();
      renderPicker();
      focusTitle();
      break;
    case 'open-slot':
      openSheet(el.getAttribute('data-slot'));
      break;
    case 'close-sheet':
      closeSheet();
      break;
    case 'choose-option':
      chooseOption(el.getAttribute('data-option'));
      break;
    case 'reset':
      state.selections = {};
      state.drafts[state.scenario.id] = {};
      refreshDesign();
      break;
    case 'start':
      startSimulation();
      break;
    case 'pause':
      togglePause();
      break;
    case 'speed':
      setSpeed(Number(el.getAttribute('data-speed')));
      break;
    case 'skip':
      finishRun({ animated: true });
      break;
    case 'retry':
      showScenario(state.scenario, { selections: state.result?.selections });
      $('.dojo-start')?.focus({ preventScroll: true });
      break;
    case 'toggle-model': {
      state.modelOpen = !state.modelOpen;
      const slot = $('.dojo-model-slot');
      if (slot) slot.innerHTML = modelHtml();
      $('[data-dojo-action="toggle-model"]')?.focus({ preventScroll: true });
      break;
    }
    case 'apply-model':
      showScenario(state.scenario, { selections: { ...state.scenario.solution } });
      $('.dojo-start')?.focus({ preventScroll: true });
      break;
    case 'share':
      shareResult();
      break;
    default:
      break;
  }
}

function onModalKeydown(event) {
  const sheetOpen = Boolean(state.sheetSlot);
  if (event.key === 'Escape' && sheetOpen) {
    // Close only the option sheet; the shared handler would close the whole modal.
    event.preventDefault();
    event.stopPropagation();
    closeSheet();
    return;
  }
  if (sheetOpen && ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) {
    const options = [...modal.querySelectorAll('.dojo-option')];
    const index = options.indexOf(document.activeElement);
    if (!options.length) return;
    let next = index;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1 + options.length) % options.length;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length;
    else if (event.key === 'Home') next = 0;
    else next = options.length - 1;
    event.preventDefault();
    options[next].focus({ preventScroll: true });
    return;
  }
  if (sheetOpen && event.key === 'Tab') {
    // Keep focus inside the sheet while it is open.
    const focusable = [...modal.querySelectorAll('.dojo-sheet__panel button')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      event.stopPropagation();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      event.stopPropagation();
      first.focus();
    } else {
      event.stopPropagation();
    }
    return;
  }
  if ((event.key === 'Enter' || event.key === ' ') && event.target.classList?.contains('dojo-node') && event.target.getAttribute('role') === 'button') {
    event.preventDefault();
    openSheet(event.target.getAttribute('data-slot'));
  }
}

// ─── entry card ──────────────────────────────────────────────

function entryArt() {
  // A tiny looping diagram: requests travel through three nodes.
  return `<svg class="dojo-entry__svg" viewBox="0 0 132 72" aria-hidden="true" focusable="false">
    <rect class="dojo-entry__zone" x="50" y="6" width="76" height="26" rx="7"/>
    <rect class="dojo-entry__zone" x="50" y="40" width="76" height="26" rx="7"/>
    <path class="dojo-entry__edge" d="M20 36C34 36 36 19 56 19M20 36C34 36 36 53 56 53M70 19H98M70 53H98"/>
    <circle class="dojo-entry__dot dojo-entry__dot--a" r="3"><animateMotion dur="2.4s" repeatCount="indefinite" path="M20 36C34 36 36 19 56 19H98"/></circle>
    <circle class="dojo-entry__dot dojo-entry__dot--b" r="3"><animateMotion dur="2.4s" begin="0.8s" repeatCount="indefinite" path="M20 36C34 36 36 53 56 53H98"/></circle>
    <circle class="dojo-entry__dot dojo-entry__dot--a" r="3"><animateMotion dur="2.4s" begin="1.6s" repeatCount="indefinite" path="M20 36C34 36 36 19 56 19H98"/></circle>
    <rect class="dojo-entry__node" x="6" y="27" width="18" height="18" rx="5"/>
    <rect class="dojo-entry__node dojo-entry__node--b" x="56" y="10" width="18" height="18" rx="5"/>
    <rect class="dojo-entry__node dojo-entry__node--b" x="56" y="44" width="18" height="18" rx="5"/>
    <rect class="dojo-entry__node dojo-entry__node--c" x="98" y="10" width="18" height="18" rx="5"/>
    <rect class="dojo-entry__node dojo-entry__node--c" x="98" y="44" width="18" height="18" rx="5"/>
  </svg>`;
}

function renderEntry() {
  const root = document.getElementById('dojoEntry');
  if (!root) return;
  const art = root.querySelector('.dojo-entry__art');
  if (art && !art.firstChild) art.innerHTML = entryArt();
  const status = root.querySelector('#dojoEntryStatus');
  if (status) {
    const summary = summarizeDojo(loadDojoProgress());
    const featured = getDojoOfTheDay(new Date());
    const today = featured ? t('dojo.entry.today', { title: tx(featured.title) }) : '';
    const stars = t('dojo.entry.progress', { stars: summary.stars, max: summary.maxStars });
    status.textContent = [today, stars].filter(Boolean).join(' ・ ');
  }
}

// ─── public API ──────────────────────────────────────────────

function parseDojoHash(hash) {
  const match = /^#dojo(?:=([a-z0-9-]+))?$/i.exec(String(hash || ''));
  if (!match) return null;
  return { scenarioId: match[1] ? match[1].toLowerCase() : null };
}

/**
 * Open the dojo. With a known `scenarioId` it opens that scenario directly,
 * otherwise the scenario picker.
 */
export function openDojo({ scenarioId } = {}) {
  ensureModal();
  state.lists = {};
  showModal();
  trackEvent('dojo_open', {});
  if (isKnownScenario(scenarioId)) {
    if (!bodyEl.firstElementChild) setHeader();
    openScenario(scenarioId);
    return;
  }
  renderPicker();
  focusTitle();
}

/**
 * Wire the entry card and deep links.
 *
 * @param {object} options
 * @param {() => ({ id: string } | null)} [options.getExam] current exam (used to highlight related scenarios)
 * @param {(el: HTMLElement) => void} [options.openModal] shared modal opener (focus handling)
 * @param {(el: HTMLElement) => void} [options.closeModal]
 * @param {(xpResult: object) => void} [options.onXp] called after XP is added (toast / dashboard refresh)
 * @param {() => void} [options.celebrate] called on a new three-star result
 * @param {(mood: string) => string|null} [options.mascot] optional mascot image URL for the debrief
 */
export function initDojo(options = {}) {
  if (state.ready) return;
  state.ready = true;
  for (const key of Object.keys(deps)) if (typeof options[key] === 'function') deps[key] = options[key];

  renderEntry();
  document.getElementById('dojoEntryBtn')?.addEventListener('click', () => openDojo());
  window.addEventListener('asn:open-dojo', (event) => openDojo({ scenarioId: event?.detail?.scenarioId }));

  onLocaleChange(() => {
    renderEntry();
    if (!modal || !isModalOpen()) return;
    if (state.view === 'picker') renderPicker();
    else if (state.view === 'debrief') renderDebrief();
    else {
      stopRun();
      renderPlay();
    }
  });

  // Deep links: #dojo and #dojo=<scenarioId>. The exam router ignores hashes it
  // does not know, so these never change the selected exam.
  window.addEventListener('hashchange', (event) => {
    const link = parseDojoHash(location.hash);
    if (!link) return;
    try {
      const previous = new URL(event.oldURL).hash;
      history.replaceState(null, '', previous || location.pathname + location.search);
    } catch {
      /* keep the hash */
    }
    openDojo(link);
  });
  const initial = parseDojoHash(INITIAL_HASH);
  if (initial) window.setTimeout(() => openDojo(initial), 0);
}
