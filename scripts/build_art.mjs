// Static profile art in the Cipher Grove theme: banner, project cards, stat tiles and link badges.
// Run locally after changing copy:  node scripts/build_art.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { C, svg, t, dots, rain, RAIN_CSS, GROW_CSS, codeVoxels, tree, plot, plant, pick, rnd, CIPHER, esc } from './theme.mjs';

const OUT = new URL('../assets/', import.meta.url);
mkdirSync(new URL('cards/', OUT), { recursive: true });
mkdirSync(new URL('badges/', OUT), { recursive: true });
const write = (p, s) => writeFileSync(new URL(p, OUT), s);
const MONO = 0.6; // Geist Mono advance, in em

// ---------- banner ----------
// The name decodes: each letter flickers through a few cipher glyphs, then settles.
function decode(word, x, y, size, { start = 250, per = 55, frames = 5, frameMs = 60, fill = C.text, weight = 600 } = {}) {
  let out = '', css = '';
  [...word].forEach((ch, i) => {
    const cx = x + i * size * MONO;
    if (ch === ' ') return;
    for (let f = 0; f < frames; f++) {
      const d = start + i * per + f * frameMs;
      out += `<text class="fr" x="${cx.toFixed(1)}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${C.phosphor}" style="animation-delay:${d}ms">${esc(pick(CIPHER, 'dec', i, f))}</text>`;
    }
    const settle = start + i * per + frames * frameMs;
    out += `<text class="fin" x="${cx.toFixed(1)}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" style="animation-delay:${settle}ms">${esc(ch)}</text>`;
  });
  css = `.fr{opacity:0;animation:flash ${frameMs}ms linear 1}@keyframes flash{0%,99%{opacity:1}100%{opacity:0}}` +
    '.fin{opacity:0;animation:on 1ms linear forwards}@keyframes on{to{opacity:1}}' +
    '@media (prefers-reduced-motion:reduce){.fr{display:none}.fin{animation:none;opacity:1}}';
  const end = start + word.length * per + frames * frameMs;
  return { out, css, end };
}

function banner() {
  const W = 1200, H = 320;
  const name = decode('Bryant Vo', 72, 156, 74);
  const cursorX = 72 + 'Bryant Vo'.length * 74 * MONO + 10;
  let b = dots(W, H);
  // rain only behind the tree, fading out toward the text
  b += `<defs><linearGradient id="fade" x1="0" x2="1"><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset=".7" stop-color="#fff" stop-opacity="1"/></linearGradient>` +
    `<mask id="m"><rect width="${W}" height="${H}" fill="url(#fade)"/></mask></defs>`;
  b += `<g mask="url(#m)">${rain(W, H, { cols: 26, x0: 560, x1: W, opacity: 0.42, seed: 'banner' })}</g>`;
  b += t(74, 82, '$ whoami', { size: 18, fill: C.text3 });
  b += name.out;
  b += `<rect class="cur" x="${cursorX.toFixed(1)}" y="104" width="30" height="58" fill="${C.phosphor}" style="animation-delay:${name.end}ms"/>`;
  b += t(74, 210, 'I build the tools my clubs and teams run on:', { size: 22, fill: C.text2 });
  b += t(74, 242, 'web apps, Mac apps, bots and the odd code tree.', { size: 22, fill: C.text2 });
  b += t(74, 288, 'bryantvo.me', { size: 18, fill: C.phosphor, weight: 500 });
  b += t(74 + 12 * 18 * MONO + 18, 288, '// De Anza College, Cupertino', { size: 18, fill: C.text3 });
  const vox = new Map();
  plot(vox, 10, { seed: 'banner' });
  tree(vox, 5, 5, 2, 5, 4, { t0: 320, seed: 'banner' });
  b += codeVoxels(vox, 11, 965, 166, { seed: 'banner' });
  const style = GROW_CSS + RAIN_CSS(H) + name.css +
    '.cur{opacity:0;animation:blink 1s steps(1) 4 forwards}@keyframes blink{0%{opacity:1}50%{opacity:0}100%{opacity:1}}' +
    '@media (prefers-reduced-motion:reduce){.cur{animation:none;opacity:1}}';
  write('banner.svg', svg(W, H, b, 'Bryant Vo. I build the tools my clubs and teams run on: web apps, Mac apps, bots and the odd code tree.', { style, bg: C.ground }));
}

// ---------- project cards ----------
const PROJECTS = [
  ['sycamore-live', 'SycaMore Live', ['Volunteer hours a school can check.', 'Rebuilt at Cal Hacks 13.0.'], 'next.js / postgres / three.js', 'tree', '#25a356'],
  ['org-system', 'The Org System', ['The member program and dashboard', 'De Anza PBL runs on.'], 'javascript / apps script / sheets', 'sunflower', '#ffd166'],
  ['open-rooms', 'Open Rooms', ["A 3D map of De Anza's free", 'classrooms, now or every week.'], 'three.js / openstreetmap', 'bonsai', '#2fbf63'],
  ['magic-tree', 'Magic Tree', ['A 3D tree whose plot is a', 'scannable QR code. MIT licensed.'], 'react / three.js', 'tree', '#1f8a4a'],
  ['mycelium', 'Mycelium', ['Finds the deadlines hiding in', 'your messages. Stays on your Mac.'], 'python / macos / local-first', 'mushroom', '#c98a5b'],
  ['infathomreel', 'InfathomReel', ['DM it an Instagram Reel and it', 'fact-checks the tool it names.'], 'next.js / instagram api / gemini', 'cactus', '#2fbf63'],
];

function card([id, name, lines, stack, kind, hue]) {
  const W = 480, H = 168;
  let b = '';
  b += t(28, 50, name, { size: 25, weight: 600, fill: C.text, ls: -0.3 });
  lines.forEach((ln, i) => {
    if (ln.length * 15.5 * MONO > 340) throw new Error(`card line too long: ${ln}`);
    b += t(28, 86 + i * 23, ln, { size: 15.5, fill: C.text2 });
  });
  b += t(28, 144, stack, { size: 13, fill: C.text3 });
  b += codeVoxels(plant(kind, hue), 11, 410, 92, { animate: false, seed: id });
  write(`cards/${id}.svg`, svg(W, H, b, `${name}: ${lines.join(' ')}`));
}

// ---------- stat tiles (three bold blocks, after a saved reel) ----------
function tiles() {
  const W = 960, H = 176, gap = 16, tw = (W - 2 * gap) / 3;
  const T = [
    ['// compete', '2nd', 'nationally', 'FBLA, Entrepreneurship', C.phosphor, '#04140a', '#0d3a1f'],
    ['// lead', '100+', 'members', 'run on the Org System I built', '#0f3d24', C.text, C.text2],
    ['// serve', 'Eagle', 'Scout', 'Earned in 2025', C.card, C.text, C.text2],
  ];
  let b = '';
  T.forEach(([k, big1, big2, small, fill, ink, ink2], i) => {
    const x = i * (tw + gap);
    b += `<rect x="${(x + 0.5).toFixed(1)}" y=".5" width="${(tw - 1).toFixed(1)}" height="${H - 1}" rx="6" fill="${fill}" stroke="${fill === C.card ? C.line : fill}"/>`;
    b += t(x + 24, 38, k, { size: 14, fill: ink2 });
    b += `<text x="${(x + 24).toFixed(1)}" y="88" font-size="31" font-weight="700" fill="${ink}" letter-spacing="-1">${esc(big1)} <tspan font-weight="400">${esc(big2)}</tspan></text>`;
    if ((big1 + ' ' + big2).length * 31 * MONO > tw - 44) throw new Error('tile too wide: ' + big1);
    b += t(x + 24, 140, small, { size: 15, fill: ink2 });
  });
  write('tiles.svg', svg(W, H, b, '2nd in the nation at FBLA Entrepreneurship. 100+ members run on the Org System I built. Eagle Scout, 2025.', { bg: null }));
}

// ---------- badges ----------
function badge(file, label, value) {
  const size = 12, cw = size * MONO, pad = 10;
  const lw = label.length * cw + pad * 2, vw = value.length * cw + pad * 2, W = Math.ceil(lw + vw), H = 26;
  const b = `<rect width="${W}" height="${H}" rx="4" fill="${C.ground}"/>` +
    `<rect x="${lw.toFixed(1)}" width="${vw.toFixed(1)}" height="${H}" rx="4" fill="${C.phosphor}"/>` +
    `<rect x="${lw.toFixed(1)}" width="6" height="${H}" fill="${C.phosphor}"/>` +
    `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="4" fill="none" stroke="${C.line}"/>` +
    t(pad, 17, label, { size, fill: C.text2 }) + t(lw + pad, 17, value, { size, fill: '#04140a', weight: 600 });
  write(`badges/${file}.svg`, svg(W, H, b, `${label}: ${value}`, { bg: null }));
}

banner();
PROJECTS.forEach(card);
tiles();
badge('portfolio', '~/web', 'bryantvo.me');
badge('linkedin', 'linkedin', 'bryant-vo');
badge('instagram', 'instagram', '@bryguy.vo');
badge('email', 'mail', 'say hello');
console.log('built banner, %d cards, tiles, 4 badges', PROJECTS.length);
