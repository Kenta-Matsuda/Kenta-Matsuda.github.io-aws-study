import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  MASCOT_CHARACTERS,
  MASCOT_COLOR_IDS,
  MASCOT_DEFAULT_COLOR,
  MASCOT_MOODS,
  MASCOT_PALETTES,
  MASCOT_VIEWBOX,
  mascotImageSrc,
  mascotMoodForColor,
  mascotSrc,
  mascotSvg,
  mascotParts,
  mascotMarkup,
  mascotMoodForEmoji,
  mascotMoodForMilestone,
  normalizeMascotMood,
  scopeSvgIds,
} from '../js/mascot.js';
import { chooseMascotColor, loadMascotColor, mascotTalk, MASCOT_COLOR_STORAGE_KEY } from '../js/mascotColor.js';
import { getMascotUrl, SHARE_MASCOT_MOODS } from '../js/shareCard.js';
import { MILESTONES } from '../js/milestones.js';
import { MILESTONE_SHARE_PAGE_IDS } from '../js/config.js';
import { iconSvg, faviconSvg } from '../scripts/lib/brand-icon.mjs';
import { OG_WIDTH, OG_HEIGHT, OG_MAX_BYTES, getOgCards, ogCardHtml, ogImageFileName } from '../scripts/lib/og-cards.mjs';

/**
 * Brand assets guard (mascot「ナビ丸」, app icon, OG / share images).
 *
 * Everything except the last describe block is a pure file check: no browser, no server.
 * The contract these tests pin down is documented in docs/issues/brand-mascot.md:
 *   - assets/mascot/mascot-<mood>.svg — standalone, viewBox 0 0 240 240, <= 8 KB, self-contained
 *     (other features draw them with <img> / new Image() onto a canvas)
 *   - icon PNGs have the pixel sizes the manifest and <link> tags promise
 *   - every OG image is exactly 1200x630 and small enough for X (hard limit 5 MB; ours < 300 KB)
 *   - share/<id>.html pages point at images that exist
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const exists = (rel) => existsSync(join(ROOT, rel));
const SITE = 'https://kenta-matsuda.github.io/Kenta-Matsuda.github.io-aws-study/';

const MASCOT_MAX_BYTES = 8 * 1024;
// Moods other features ask for by name.
const REQUIRED_MOODS = ['idle', 'happy', 'cheer', 'think', 'sleepy', 'wave', 'surprise', 'oops', 'proud', 'sage'];
// Moods drawn from their file (js/dailyHub.js, js/shareCard.js); the others are only inlined.
const FILE_MOODS = [...new Set(['idle', 'happy', 'cheer', 'think', 'sleepy', 'wave', 'oops', ...SHARE_MASCOT_MOODS])];
// Moods without the book on the head: ナビ丸 is reading it, or has put on the wizard hat.
const HATLESS_MOODS = ['study', 'sage'];
const PROP_MOODS = ['study', 'sleep', 'king', 'sage'];

/** Width/height from a PNG's IHDR chunk (throws if the file is not a PNG). */
function pngSize(rel) {
  const buf = readFileSync(join(ROOT, rel));
  const signature = buf.subarray(0, 8).toString('hex');
  if (signature !== '89504e470d0a1a0a' || buf.subarray(12, 16).toString('latin1') !== 'IHDR') {
    throw new Error(`${rel} is not a PNG`);
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
}

/** Things a self-contained, canvas-safe SVG must not contain. */
function svgViolations(svg) {
  const found = [];
  if (/<image[\s>]/i.test(svg)) found.push('<image>');
  if (/<foreignObject[\s>]/i.test(svg)) found.push('<foreignObject>');
  if (/<script[\s>]/i.test(svg)) found.push('<script>');
  if (/<text[\s>]/i.test(svg)) found.push('<text>');
  if (/@import|@font-face/i.test(svg)) found.push('@import/@font-face');
  for (const m of svg.matchAll(/\b(?:xlink:)?href\s*=\s*"([^"]*)"/gi)) {
    if (!m[1].startsWith('#')) found.push(`external href "${m[1]}"`);
  }
  for (const m of svg.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) {
    if (!m[1].startsWith('#')) found.push(`external url(${m[1]})`);
  }
  return found;
}

function metaContent(html, attr, name) {
  const re = new RegExp(`<meta\\s+${attr}="${name}"\\s+content="([^"]*)"`, 'i');
  const m = html.match(re);
  return m ? m[1] : null;
}

/** Repo-relative path of an absolute site URL (null when it points elsewhere). */
function sitePath(url) {
  return typeof url === 'string' && url.startsWith(SITE) ? url.slice(SITE.length) : null;
}

test.describe('mascot SVG files', () => {
  test('all moods are defined', () => {
    for (const mood of REQUIRED_MOODS) expect(MASCOT_MOODS).toContain(mood);
    expect(new Set(MASCOT_MOODS).size).toBe(MASCOT_MOODS.length);
    expect(MASCOT_MOODS.length).toBeGreaterThanOrEqual(28);
  });

  test('assets/mascot holds exactly one file per mood', () => {
    const files = readdirSync(join(ROOT, 'assets/mascot')).sort();
    expect(files).toEqual(MASCOT_MOODS.map((m) => `mascot-${m}.svg`).sort());
  });

  for (const mood of MASCOT_MOODS) {
    test(`mascot-${mood}.svg is a small, self-contained 240x240 SVG`, () => {
      const rel = `assets/mascot/mascot-${mood}.svg`;
      expect(exists(rel), `${rel} is missing`).toBe(true);
      const svg = read(rel);
      expect(statSync(join(ROOT, rel)).size).toBeLessThanOrEqual(MASCOT_MAX_BYTES);
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
      expect(svg).toContain('viewBox="0 0 240 240"');
      expect(svgViolations(svg)).toEqual([]);
      // Transparent background: nothing paints the whole canvas.
      expect(svg).not.toMatch(/<rect[^>]*width="240"[^>]*height="240"/);
      // Static file (no CSS / SMIL animation), so canvas draws are deterministic.
      expect(svg).not.toMatch(/<style[\s>]|<animate/i);
    });

    test(`mascot-${mood}.svg matches js/mascot.js (run scripts/generate-mascot.mjs)`, () => {
      expect(read(`assets/mascot/mascot-${mood}.svg`)).toBe(mascotSvg(mood));
    });
  }

  test('body geometry is identical across moods', () => {
    const bodyOf = (mood) => {
      const svg = mascotSvg(mood);
      const start = svg.indexOf('<g class="mascot-body" id="mascot-body">');
      const end = svg.indexOf('<g class="mascot-face">');
      expect(start, `${mood}: body group`).toBeGreaterThan(-1);
      expect(end, `${mood}: face group`).toBeGreaterThan(start);
      return svg.slice(start, end);
    };
    const reference = bodyOf('idle');
    expect(reference.length).toBeGreaterThan(400);
    for (const mood of MASCOT_MOODS) expect(bodyOf(mood), mood).toBe(reference);
  });

  test('animatable parts carry the same ids and classes in every mood', () => {
    for (const mood of MASCOT_MOODS) {
      const svg = mascotSvg(mood);
      for (const hook of [
        'class="mascot-shadow"',
        'class="mascot-figure"',
        'class="mascot-pose"',
        'class="mascot-body" id="mascot-body"',
        'class="mascot-face"',
        'class="mascot-leg mascot-leg--l" id="mascot-leg-l"',
        'class="mascot-leg mascot-leg--r" id="mascot-leg-r"',
        'class="mascot-arm mascot-arm--l" id="mascot-arm-l"',
        'class="mascot-arm mascot-arm--r" id="mascot-arm-r"',
        'class="mascot-cheeks"',
        'class="mascot-eyes" id="mascot-eyes"',
        'class="mascot-mouth"',
      ]) {
        expect(svg, `${mood}: ${hook}`).toContain(hook);
      }
      expect(svg.match(/class="mascot-eyes"/g)).toHaveLength(1);
    }
    for (const mood of MASCOT_MOODS) {
      expect(mascotSvg(mood).includes('class="mascot-hat"'), mood).toBe(!HATLESS_MOODS.includes(mood));
      expect(mascotSvg(mood).includes('class="mascot-ribbon"'), mood).toBe(!HATLESS_MOODS.includes(mood));
      expect(mascotSvg(mood).includes('class="mascot-prop"'), mood).toBe(PROP_MOODS.includes(mood));
    }
    // CSS transforms replace SVG transform attributes, so the animated wrapper must not carry one.
    for (const mood of MASCOT_MOODS) {
      expect(mascotSvg(mood)).not.toMatch(/<g class="mascot-(?:arm[^"]*|leg[^"]*|hat|ribbon|figure|eyes)"[^>]*\stransform=/);
    }
  });

  test('moods differ from each other', () => {
    const faces = MASCOT_MOODS.map((mood) => {
      const svg = mascotSvg(mood);
      return svg.slice(svg.indexOf('<g class="mascot-face">'));
    });
    expect(new Set(faces).size).toBe(MASCOT_MOODS.length);
  });
});

test.describe('mascot helpers (pure)', () => {
  test('normalizeMascotMood falls back to idle', () => {
    expect(normalizeMascotMood('cheer')).toBe('cheer');
    expect(normalizeMascotMood('nope')).toBe('idle');
    expect(normalizeMascotMood(undefined)).toBe('idle');
  });

  test('mascotSrc builds the file URL', () => {
    expect(mascotSrc('cheer')).toBe('./assets/mascot/mascot-cheer.svg');
    expect(mascotSrc('unknown')).toBe('./assets/mascot/mascot-idle.svg');
    expect(mascotSrc('wave', '../assets/mascot')).toBe('../assets/mascot/mascot-wave.svg');
    expect(mascotSrc('wave', '/a/')).toBe('/a/mascot-wave.svg');
    for (const mood of MASCOT_MOODS) {
      expect(exists(mascotSrc(mood).replace(/^\.\//, '')), mood).toBe(true);
    }
  });

  test('mascotSvg and mascotParts agree', () => {
    for (const mood of MASCOT_MOODS) {
      const svg = mascotSvg(mood);
      const parts = mascotParts(mood);
      expect(svg).toContain(`viewBox="${MASCOT_VIEWBOX}"`);
      expect(svg).toContain(`data-mood="${mood}"`);
      expect(svg).toContain(parts.defs);
      expect(svg).toContain(parts.shadow);
      expect(svg).toContain(parts.figure);
      if (parts.fx) expect(svg).toContain(parts.fx);
    }
    expect(mascotSvg('nope')).toBe(mascotSvg('idle'));
  });

  test('scopeSvgIds makes ids and their references unique per instance', () => {
    const scoped = scopeSvgIds(mascotSvg('idle'), 'm7');
    expect(scoped).toContain('<clipPath id="mascot-clip-m7">');
    expect(scoped).toContain('clip-path="url(#mascot-clip-m7)"');
    expect(scoped).toContain('id="mascot-eyes-m7"');
    expect(scoped).not.toMatch(/id="mascot-clip"|url\(#mascot-clip\)/);
    // Every url(#...) reference still resolves to an id in the same string.
    const ids = new Set([...scoped.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    for (const m of scoped.matchAll(/url\(#([^)]+)\)/g)) expect(ids.has(m[1]), m[1]).toBe(true);
    // Suffixes are sanitised; an empty suffix leaves the SVG untouched.
    expect(scopeSvgIds('<g id="a"/>', 'x"y z')).toBe('<g id="a-xyz"/>');
    expect(scopeSvgIds('<g id="a"/>', '')).toBe('<g id="a"/>');
  });

  test('mascotMarkup: decorative by default, labelled on request', () => {
    const decorative = mascotMarkup('happy');
    expect(decorative).toMatch(/^<svg [^>]*class="mascot mascot--happy"/);
    expect(decorative).toContain('aria-hidden="true"');
    expect(decorative).toContain('focusable="false"');
    expect(decorative).not.toContain('role="img"');
    expect(decorative).not.toMatch(/^<svg [^>]*\swidth=/);

    const labelled = mascotMarkup('wave', { size: 64, animate: true, label: 'ナビ丸 "<hi>" & co', uid: 'a1' });
    expect(labelled).toMatch(/^<svg [^>]*class="mascot mascot--wave mascot--animate"/);
    expect(labelled).toMatch(/^<svg [^>]*width="64" height="64"/);
    expect(labelled).toContain('role="img" aria-label="ナビ丸 &quot;&lt;hi&gt;&quot; &amp; co"');
    expect(labelled).not.toMatch(/^<svg [^>]*aria-hidden/);
    expect(labelled).toContain('id="mascot-clip-a1"');
    expect(labelled.match(/<svg/g)).toHaveLength(1);
    expect(labelled.trim().endsWith('</svg>')).toBe(true);

    expect(mascotMarkup('nope')).toContain('data-mood="idle"');
    expect(mascotMarkup('idle', { size: -3 })).not.toMatch(/^<svg [^>]*\swidth=/);
  });

  test('mascotMoodForEmoji maps dashboard highlights to moods', () => {
    expect(mascotMoodForEmoji('🔥')).toBe('focus');
    expect(mascotMoodForEmoji('🎯')).toBe('cheer');
    expect(mascotMoodForEmoji('🏆')).toBe('proud');
    expect(mascotMoodForEmoji('👍')).toBe('happy');
    expect(mascotMoodForEmoji('📈')).toBe('think');
    expect(mascotMoodForEmoji('🌅')).toBe('wave');
    expect(mascotMoodForEmoji('🧪')).toBe('idle');
    expect(mascotMoodForEmoji(undefined)).toBe('idle');
  });

  test('mascotMoodForMilestone: the higher titles act grown-up', () => {
    expect(MILESTONES.slice(12).map((m) => mascotMoodForMilestone(m.id))).toEqual([
      'proud', 'proud', 'king', 'king', 'sage', 'sage', 'sparkle', 'sparkle',
    ]);
    expect(mascotMoodForMilestone(undefined)).toBe('cheer');
  });

  test('six colours: same shapes, their own paint, and names that are not colours only', () => {
    expect(MASCOT_COLOR_IDS).toEqual(['sky', 'honey', 'sakura', 'tomato', 'grape', 'milk']);
    expect(MASCOT_DEFAULT_COLOR).toBe('sky');
    const shape = (svg, id) => Object.entries(MASCOT_PALETTES[id]).reduce(
      (out, [part, value]) => out.replaceAll(`fill="${value}"`, `fill="${part}"`).replaceAll(`stroke="${value}"`, `stroke="${part}"`),
      svg,
    );
    for (const id of MASCOT_COLOR_IDS) {
      for (const mood of MASCOT_MOODS) {
        const svg = mascotSvg(mood, id);
        expect(svg).toContain(`data-color="${id}"`);
        expect(svg).toContain(`fill="${MASCOT_PALETTES[id].body}"`);
        expect(svgViolations(svg), `${id}/${mood}`).toEqual([]);
        expect(Buffer.byteLength(svg)).toBeLessThanOrEqual(MASCOT_MAX_BYTES);
      }
      if (id !== 'milk') { // milk's highlight is plain white, like the paper and the eyes
        expect(shape(mascotSvg('idle', id), id).replace(/data-color="\w+"/, '')).toBe(shape(mascotSvg('idle'), 'sky').replace(/data-color="\w+"/, ''));
      }
    }
    expect(mascotSvg('idle', 'green')).toBe(mascotSvg('idle'));
  });

  test('each colour has its own habits, and never scolds after a wrong answer', () => {
    expect(Object.keys(MASCOT_CHARACTERS)).toEqual([...MASCOT_COLOR_IDS]);
    const faces = new Set();
    for (const id of MASCOT_COLOR_IDS) {
      const { habit, talk } = MASCOT_CHARACTERS[id];
      for (const [mood, shown] of Object.entries(habit)) {
        expect(MASCOT_MOODS, `${id}: ${mood}`).toContain(mood);
        expect(MASCOT_MOODS, `${id}: ${shown}`).toContain(shown);
      }
      expect(talk).toHaveLength(3);
      for (const mood of talk) expect(MASCOT_MOODS).toContain(mood);
      expect(['sulk', 'laugh', 'focus', 'proud']).not.toContain(mascotMoodForColor('oops', id));
      faces.add(JSON.stringify(habit));
    }
    expect(faces.size).toBe(MASCOT_COLOR_IDS.length);
    expect(mascotMoodForColor('happy')).toBe('happy');
    expect(mascotMoodForColor('happy', 'sakura')).toBe('love');
    expect(mascotMoodForColor('cheer', 'sakura')).toBe('cheer');
    expect(mascotMoodForColor('nope', 'nope')).toBe('idle');
  });

  test('images in another colour are self-contained data URLs', () => {
    expect(mascotImageSrc('cheer')).toBe('./assets/mascot/mascot-cheer.svg');
    const url = mascotImageSrc('happy', 'sakura');
    expect(url.startsWith('data:image/svg+xml,')).toBe(true);
    expect(decodeURIComponent(url.slice('data:image/svg+xml,'.length))).toBe(mascotSvg('love', 'sakura'));
    // Share cards: file for the default colour, data URL (unchanged by URL resolution) for the others.
    expect(getMascotUrl('cheer', 'https://example.com/app/')).toBe('https://example.com/app/assets/mascot/mascot-cheer.svg');
    expect(getMascotUrl('cheer', 'https://example.com/app/', 'grape')).toBe(mascotImageSrc('cheer', 'grape'));
  });

  test('the chosen colour is saved, and anything unusable means the default', () => {
    const memory = () => {
      const map = new Map();
      return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
    };
    const storage = memory();
    expect(loadMascotColor(storage)).toBe('sky');
    expect(chooseMascotColor('milk', { storage, doc: null })).toBe('milk');
    expect(storage.getItem(MASCOT_COLOR_STORAGE_KEY)).toBe('milk');
    expect(loadMascotColor(storage)).toBe('milk');
    storage.setItem(MASCOT_COLOR_STORAGE_KEY, 'green');
    expect(loadMascotColor(storage)).toBe('sky');
    const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    expect(loadMascotColor(broken)).toBe('sky');
    expect(chooseMascotColor('grape', { storage: broken, doc: null })).toBe('grape');
    chooseMascotColor('sky', { storage, doc: null });
  });

  test('mascotTalk goes through the three lines and starts over', () => {
    expect(mascotTalk('honey', 0)).toEqual({ mood: 'hum', lineKey: 'mascot.colors.honey.line1' });
    expect(mascotTalk('honey', 2).lineKey).toBe('mascot.colors.honey.line3');
    expect(mascotTalk('honey', 3)).toEqual(mascotTalk('honey', 0));
    expect(mascotTalk('nope', NaN).lineKey).toBe('mascot.colors.sky.line1');
  });

  test('mascot locale strings exist in ja and en with the same keys', () => {
    const ja = JSON.parse(read('js/locales/ja.json')).mascot;
    const en = JSON.parse(read('js/locales/en.json')).mascot;
    expect(Object.keys(ja)).toEqual(Object.keys(en));
    for (const dict of [ja, en]) {
      expect(Object.keys(dict.colors)).toEqual([...MASCOT_COLOR_IDS]);
      const { colors, ...texts } = dict;
      for (const color of Object.values(colors)) expect(Object.keys(color)).toEqual(['name', 'trait', 'line1', 'line2', 'line3']);
      for (const value of [...Object.values(texts), ...Object.values(colors).flatMap((c) => Object.values(c))]) {
        expect(typeof value).toBe('string');
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }
  });
});

test.describe('app icon', () => {
  const PNG_SIZES = {
    'assets/icon-192.png': 192,
    'assets/icon-512.png': 512,
    'assets/icon-maskable-512.png': 512,
    'assets/apple-touch-icon.png': 180,
    'assets/favicon-32.png': 32,
  };

  for (const [rel, size] of Object.entries(PNG_SIZES)) {
    test(`${rel} is ${size}x${size}`, () => {
      expect(exists(rel), `${rel} is missing`).toBe(true);
      const png = pngSize(rel);
      expect([png.width, png.height]).toEqual([size, size]);
      expect(png.bytes).toBeLessThan(200 * 1024);
    });
  }

  test('SVG masters match scripts/lib/brand-icon.mjs (run scripts/generate-icons.mjs)', () => {
    expect(read('assets/icon.svg')).toBe(iconSvg());
    expect(read('assets/icon-maskable.svg')).toBe(iconSvg({ maskable: true }));
    expect(read('assets/favicon.svg')).toBe(faviconSvg());
  });

  test('SVG masters are self-contained', () => {
    for (const rel of ['assets/icon.svg', 'assets/icon-maskable.svg', 'assets/favicon.svg']) {
      const svg = read(rel);
      expect(svgViolations(svg), rel).toEqual([]);
      expect(svg, rel).toMatch(/viewBox="0 0 (512 512|64 64)"/);
    }
  });

  test('the maskable icon is full-bleed and keeps the motif in the safe zone', () => {
    const svg = iconSvg({ maskable: true });
    // Full-bleed background: a 512x512 rect without rounded corners.
    expect(svg).toMatch(/<rect width="512" height="512" fill="url\(#icon-bg\)"\/>/);
    expect(iconSvg()).toMatch(/<rect width="512" height="512" rx="112" fill="url\(#icon-bg\)"\/>/);
    // The mascot (feet and book) reaches at most 105 units from its centre; at the maskable scale that
    // must stay inside the 80% safe circle (radius 204.8px).
    const scale = Number(svg.match(/scale\(([\d.]+)\)/)?.[1]);
    expect(scale).toBeGreaterThan(1.5);
    expect(105 * scale).toBeLessThanOrEqual(0.4 * 512);
  });

  test('manifest.json icons exist and have the declared sizes', () => {
    const manifest = JSON.parse(read('manifest.json'));
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons) {
      const rel = icon.src.replace(/^\.\//, '');
      expect(exists(rel), `${icon.src} is missing`).toBe(true);
      if (icon.type === 'image/png') {
        const png = pngSize(rel);
        expect(`${png.width}x${png.height}`, icon.src).toBe(icon.sizes);
      }
    }
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  test('index.html icon links point at files that exist', () => {
    const html = read('index.html');
    const links = [...html.matchAll(/<link\s+rel="(icon|apple-touch-icon|manifest)"[^>]*href="([^"]+)"/g)];
    expect(links.length).toBeGreaterThanOrEqual(4);
    for (const [, rel, href] of links) {
      expect(exists(href.replace(/^\.\//, '')), `${rel}: ${href}`).toBe(true);
    }
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="./assets/favicon.svg">');
    expect(html).toMatch(/<link rel="apple-touch-icon"[^>]*href="\.\/assets\/apple-touch-icon\.png">/);
  });
});

test.describe('OG / share images', () => {
  const ogFiles = readdirSync(join(ROOT, 'assets/og')).filter((f) => f.endsWith('.png')).sort();

  test('there is one card per milestone plus the site default', () => {
    const expected = ['default.png', ...MILESTONES.map((m) => ogImageFileName(m.id))].sort();
    expect(ogFiles).toEqual(expected);
    expect(getOgCards().map((c) => c.file).sort()).toEqual(expected);
  });

  test('every OG PNG is exactly 1200x630 and under 300 KB', () => {
    expect([OG_WIDTH, OG_HEIGHT, OG_MAX_BYTES]).toEqual([1200, 630, 300 * 1024]);
    for (const file of ogFiles) {
      const png = pngSize(`assets/og/${file}`);
      expect([png.width, png.height], file).toEqual([1200, 630]);
      expect(png.bytes, `${file} is ${(png.bytes / 1024).toFixed(1)} KB`).toBeLessThan(OG_MAX_BYTES);
    }
  });

  test('card templates carry the Japanese title and a cheer line, without external resources', () => {
    for (const card of getOgCards()) {
      const html = ogCardHtml(card);
      expect(html, card.id).toContain('<svg');
      // Self-contained: no images, stylesheets, script files or remote URLs (system fonts only).
      expect(html, card.id).not.toMatch(/<img[\s>]|<link[\s>]|\ssrc=|@import|@font-face|https?:\/\/(?!www\.w3\.org\/)/);
      expect(typeof card.line === 'string' && card.line.length > 0, card.id).toBe(true);
      if (card.kind === 'milestone') {
        const milestone = MILESTONES.find((m) => m.id === card.id);
        // The title may be split over two lines; compare without the line break.
        expect(card.titleLines.join(''), card.id).toBe(milestone.title);
        for (const line of card.titleLines) expect(html, card.id).toContain(line);
      }
    }
    const fallback = getOgCards().find((c) => c.id === 'default');
    expect(ogCardHtml(fallback)).toContain('AWS認定 全13資格対応・無料の学習ナビゲーター');
  });

  test('index.html uses the lightweight default card with correct dimensions', () => {
    const html = read('index.html');
    const og = metaContent(html, 'property', 'og:image');
    const twitter = metaContent(html, 'name', 'twitter:image');
    expect(og).toBe(`${SITE}assets/og/default.png`);
    expect(twitter).toBe(og);
    expect(exists(sitePath(og))).toBe(true);
    expect(metaContent(html, 'property', 'og:image:width')).toBe('1200');
    expect(metaContent(html, 'property', 'og:image:height')).toBe('630');
    expect(metaContent(html, 'name', 'twitter:card')).toBe('summary_large_image');
  });

  const sharePages = readdirSync(join(ROOT, 'share')).filter((f) => f.endsWith('.html')).sort();

  test('every share page references an existing 1200x630 image', () => {
    expect(sharePages.length).toBe(MILESTONES.length);
    for (const file of sharePages) {
      const html = read(`share/${file}`);
      const id = file.replace(/\.html$/, '');
      const og = metaContent(html, 'property', 'og:image');
      const rel = sitePath(og);
      expect(rel, `${file}: og:image must be an absolute URL on this site`).not.toBeNull();
      expect(exists(rel), `${file}: ${rel} is missing`).toBe(true);
      expect(metaContent(html, 'property', 'og:image:secure_url'), file).toBe(og);
      expect(metaContent(html, 'name', 'twitter:image'), file).toBe(og);
      expect(metaContent(html, 'property', 'og:image:width'), file).toBe('1200');
      expect(metaContent(html, 'property', 'og:image:height'), file).toBe('630');
      expect(metaContent(html, 'name', 'twitter:card'), file).toBe('summary_large_image');
      const png = pngSize(rel);
      expect([png.width, png.height], file).toEqual([1200, 630]);
      expect(metaContent(html, 'property', 'og:url'), file).toBe(`${SITE}share/${file}`);
      // The page for a milestone shows that milestone's card and its current title.
      const milestone = MILESTONES.find((m) => m.id === id);
      expect(milestone, `${file} has no matching milestone`).toBeTruthy();
      expect(rel, file).toBe(`assets/og/${ogImageFileName(id)}`);
      expect(metaContent(html, 'property', 'og:description'), file).toContain(milestone.title);
    }
  });

  test('MILESTONE_SHARE_PAGE_IDS only lists milestones that have a share page', () => {
    expect(new Set(MILESTONE_SHARE_PAGE_IDS).size).toBe(MILESTONE_SHARE_PAGE_IDS.length);
    for (const id of MILESTONE_SHARE_PAGE_IDS) {
      expect(sharePages, id).toContain(`${id}.html`);
      expect(MILESTONES.some((m) => m.id === id), id).toBe(true);
    }
    // Every milestone is shareable.
    expect([...MILESTONE_SHARE_PAGE_IDS].sort()).toEqual(MILESTONES.map((m) => m.id).sort());
  });
});

test.describe('service worker precache', () => {
  test('APP_SHELL lists the mascot runtime files, and they exist', () => {
    const sw = read('sw.js');
    const shell = [...sw.matchAll(/^\s*'(\.\/[^']+)',\s*$/gm)].map((m) => m[1]);
    const required = [
      './js/mascot.js',
      './js/mascotColor.js',
      './js/mascotItems.js',
      './js/wardrobe.js',
      './assets/mascot.css',
      './assets/favicon.svg',
      './assets/favicon-32.png',
      ...FILE_MOODS.map((mood) => mascotSrc(mood)),
    ];
    for (const path of required) {
      expect(shell, path).toContain(path);
      expect(exists(path.replace(/^\.\//, '')), path).toBe(true);
    }
    // Brand assets in the shell must all be real files (a 404 here fails the whole SW install).
    for (const path of shell.filter((p) => p.startsWith('./assets/') && !p.includes('/vendor/'))) {
      expect(exists(path.replace(/^\.\//, '')), path).toBe(true);
    }
  });
});

test.describe('brand placements in the app', () => {
  // Loading the whole app (CDN scripts included) can take 15-20 s on a busy machine;
  // leave headroom over the 30 s default so these do not flake when suites run side by side.
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('asn_locale', 'ja');
      localStorage.setItem(
        'asn_study_state_v1',
        JSON.stringify({
          schemaVersion: 2,
          profile: { name: 'testuser' },
          xp: { total: 0, history: [], weekRing: [] },
          quizHistory: [],
        }),
      );
    });
  });

  test('header mark and highlight-panel mascot render', async ({ page }) => {
    await page.goto('/#clf');
    await page.waitForFunction(() => window.__APP_READY__ === true);

    // Header brand mark: the favicon mark, decoded successfully.
    const mark = page.locator('#brandMark');
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute('src', './assets/favicon.svg');
    await expect.poll(() => mark.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);

    // 今日のハイライト: an inlined, animated mascot instead of the old emoji.
    await expect(page.locator('#dailyHighlight')).toBeVisible();
    const mascot = page.locator('#highlightMascot svg.mascot');
    await expect(mascot).toBeVisible();
    await expect(mascot).toHaveClass(/mascot--animate/);
    await expect(mascot).toHaveAttribute('viewBox', '0 0 240 240');
    const mood = await mascot.getAttribute('data-mood');
    expect(MASCOT_MOODS).toContain(mood);
    const box = await mascot.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(48);
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    await expect(page.locator('#highlightText')).not.toBeEmpty();
    // The tooltip is translated, never a raw key.
    const title = await page.locator('#mascotTalkBtn').getAttribute('title');
    expect(title).toContain('ナビ丸');
    expect(title).not.toContain('mascot.');

    // Toast and XP-bar placeholders are hydrated with the documented moods.
    await expect(page.locator('#milestoneToast svg.mascot')).toHaveAttribute('data-mood', 'cheer');
    await expect(page.locator('#streakMilestoneToast svg.mascot')).toHaveAttribute('data-mood', 'cheer');
    await expect(page.locator('#missionToast svg.mascot')).toHaveAttribute('data-mood', 'happy');
    await expect(page.locator('#xpWalker svg.mascot')).toHaveCount(1);
    await expect(page.locator('[data-mascot]:not(:has(svg.mascot))')).toHaveCount(0);

    // Ids are unique per inlined copy, so every clip-path resolves inside its own SVG.
    const idReport = await page.evaluate(() => {
      const ids = [...document.querySelectorAll('svg.mascot [id]')].map((el) => el.id);
      const broken = [...document.querySelectorAll('svg.mascot [clip-path]')].filter((el) => {
        const ref = el.getAttribute('clip-path').match(/url\(#([^)]+)\)/)?.[1];
        return !ref || !el.closest('svg').querySelector(`#${CSS.escape(ref)}`);
      }).length;
      return { total: ids.length, unique: new Set(ids).size, broken };
    });
    expect(idReport.total).toBeGreaterThan(0);
    expect(idReport.unique).toBe(idReport.total);
    expect(idReport.broken).toBe(0);
  });

  test('tapping the mascot makes it talk', async ({ page }) => {
    await page.goto('/#clf');
    await page.waitForFunction(() => window.__APP_READY__ === true);
    const button = page.getByRole('button', { name: 'ナビ丸に話しかける' });
    const line = page.locator('#mascotLine');
    await expect(line).toBeEmpty();
    const heard = [];
    for (let i = 0; i < 3; i += 1) {
      await button.press('Enter');
      heard.push(await line.textContent());
    }
    expect(new Set(heard).size).toBe(3);
    await expect(button).toBeFocused();
    await expect(page.locator('#highlightMascot svg.mascot')).toHaveAttribute('data-mood', 'happy');
  });

  test('wardrobe: another colour repaints every mascot and is kept (320 px)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/#clf');
    await page.waitForFunction(() => window.__APP_READY__ === true);
    await expect(page.locator('#dhMascotImg')).toHaveAttribute('src', /mascot-\w+\.svg$/);
    await page.locator('#settingsBtn').click();
    await page.locator('#settingsModal [data-open-wardrobe]').click();
    const colors = page.getByRole('group', { name: '体の色' }).getByRole('radio');
    await expect(colors).toHaveCount(MASCOT_COLOR_IDS.length);
    await expect(page.getByRole('radio', { name: 'そら' })).toBeChecked();
    for (const label of await page.locator('#mascotPickerColors .mascot-picker__color').all()) {
      const box = await label.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    await page.getByRole('radio', { name: 'さくら' }).check();
    await expect(page.locator('#mascotPickerTrait')).toHaveText('ほめ上手の甘えんぼう。');
    const others = () => page.evaluate(() => [...document.querySelectorAll('svg.mascot')].filter((el) => el.dataset.color !== 'sakura').length);
    expect(await others()).toBe(0);
    await expect(page.locator('#dhMascotImg')).toHaveAttribute('src', /^data:image\/svg\+xml,/);
    await expect(page.locator('#dhMascot')).toHaveAttribute('data-loaded', 'true');

    await page.reload();
    await page.waitForFunction(() => window.__APP_READY__ === true);
    expect(await others()).toBe(0);
  });

  test('mascot animations run by default and stop under prefers-reduced-motion', async ({ page }) => {
    await page.goto('/#clf');
    await page.waitForFunction(() => window.__APP_READY__ === true);
    const figure = page.locator('#highlightMascot svg.mascot .mascot-figure');
    await expect(figure).toHaveCount(1);
    const animationName = () => figure.evaluate((el) => getComputedStyle(el).animationName);
    expect(await animationName()).toMatch(/^mascot-/);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await animationName()).toBe('none');
    const walker = page.locator('#xpWalker svg.mascot .mascot-figure');
    expect(await walker.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  });

  test('share pages serve their card image', async ({ page, request }) => {
    for (const id of ['sage', 'senior_architect']) {
      await page.goto(`/share/${id}.html`);
      const image = await page.locator('meta[property="og:image"]').getAttribute('content');
      const local = image.replace('https://kenta-matsuda.github.io/Kenta-Matsuda.github.io-aws-study', '');
      const res = await request.get(local);
      expect(res.status(), local).toBe(200);
      expect(res.headers()['content-type']).toContain('image/png');
    }
  });
});
