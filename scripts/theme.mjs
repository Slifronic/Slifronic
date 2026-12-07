// Cipher Grove: the profile's theme. A dark phosphor-green ground, Geist Mono everywhere, and plants
// built from voxels whose faces are lit with code glyphs. Shared by build_art.mjs (static art) and
// build_stats.mjs (the daily Action).
import { readFileSync } from 'node:fs';

export const C = {
  ground: '#030a06',   // page-level images
  card: '#06120b',     // cards
  grid: '#0d2618',     // circuit dots
  line: '#163d27',
  text: '#d4fbe0',
  text2: '#8fd8a8',
  text3: '#5a9e72',
  phosphor: '#3cff86',
  mint: '#a8ffc4',
  amber: '#ffd166',
  bloom: '#ff8fb1',
  soil: '#3b2a1e',
  bark: '#6b4b34',
};
export const LEAF = ['#17673a', '#1f8a4a', '#25a356', '#46e07e', '#7dffa8'];
export const RAMP = ['#0b1f14', '#145c33', '#1f9a4f', '#3fdc76', '#a8ffc4'];
export const CIPHER = '01{}[]<>/\\|=+*#$%&;:~0123456789abcdef';

const FONT = readFileSync(new URL('./geistmono.woff2.b64', import.meta.url), 'utf8').trim();
export const FONT_CSS = `@font-face{font-family:"GM";src:url(data:font/woff2;base64,${FONT}) format("woff2");font-weight:100 900}` +
  `text{font-family:"GM",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-kerning:normal}`;

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// deterministic 0..1 from any key
export function rnd(...k) {
  let h = 2166136261;
  for (const ch of k.join('|')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967295;
}
export const pick = (arr, ...k) => arr[Math.floor(rnd(...k) * arr.length) % arr.length];

export function shade(hex, f) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const m = f < 1 ? c.map((v) => v * f) : c.map((v) => v + (255 - v) * (f - 1));
  return '#' + m.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}

export function svg(W, H, body, aria, { style = '', rx = 6, bg = C.card, border = true } = {}) {
  const frame = bg ? `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="${rx}" fill="${bg}"${border ? ` stroke="${C.line}"` : ''}/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(aria)}">` +
    `<style>${FONT_CSS}${style}</style>${frame}${body}</svg>`;
}

export const t = (x, y, s, { size = 16, fill = C.text, weight = 400, anchor = 'start', ls = 0, extra = '' } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}"` +
  `${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${ls ? ` letter-spacing="${ls}"` : ''}${extra}>${esc(s)}</text>`;

// faint circuit dot grid
export function dots(W, H, step = 24, fill = C.grid) {
  return `<defs><pattern id="dots" width="${step}" height="${step}" patternUnits="userSpaceOnUse">` +
    `<circle cx="${step / 2}" cy="${step / 2}" r="1" fill="${fill}"/></pattern></defs>` +
    `<rect width="${W}" height="${H}" rx="6" fill="url(#dots)"/>`;
}

// fill-mode both: hidden only while the animation runs, so a renderer that skips SVG animation
// still shows everything
export const GROW_CSS = '.v{animation:grow .55s cubic-bezier(.23,1,.32,1) both}' +
  '@keyframes grow{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}' +
  '@media (prefers-reduced-motion:reduce){.v{animation:none}}';

// ---------- voxels lit with code ----------
// vox: Map key "x,y,z" -> { col, delay }. Isometric, painter-sorted, hidden faces culled.
// Each visible face is a dark tinted plate with one glyph on it, brightest on top.
export function codeVoxels(vox, s, ox, oy, { animate = true, seed = 'v' } = {}) {
  const a = s * Math.sqrt(3) / 2, b = s / 2;
  const P = (x, y, z) => [ox + (x - y) * a, oy + (x + y) * b - z * s];
  const pts = (...ps) => ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const has = (x, y, z) => vox.has(`${x},${y},${z}`);
  const keys = [...vox.keys()].map((k) => k.split(',').map(Number)).sort((p, q) => (p[0] + p[1] + p[2]) - (q[0] + q[1] + q[2]) || p[2] - q[2]);
  const fs = (s * 0.78).toFixed(1);
  let out = '';
  for (const [x, y, z] of keys) {
    const { col, delay } = vox.get(`${x},${y},${z}`);
    let g = '';
    const face = (poly, center, plate, glyphFill, k) => {
      g += `<polygon fill="${plate}" points="${poly}"/>`;
      g += `<text x="${center[0].toFixed(1)}" y="${(center[1] + s * 0.27).toFixed(1)}" font-size="${fs}" font-weight="600" text-anchor="middle" fill="${glyphFill}">${esc(pick(CIPHER, seed, x, y, z, k))}</text>`;
    };
    if (!has(x, y, z + 1)) {
      const c = P(x + 0.5, y + 0.5, z + 1);
      face(pts(P(x, y, z + 1), P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)), c, shade(col, 0.46), shade(col, 1.22), 't');
    }
    if (!has(x + 1, y, z)) {
      const c = P(x + 1, y + 0.5, z + 0.5);
      face(pts(P(x + 1, y, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1)), c, shade(col, 0.33), shade(col, 0.95), 'r');
    }
    if (!has(x, y + 1, z)) {
      const c = P(x + 0.5, y + 1, z + 0.5);
      face(pts(P(x, y + 1, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)), c, shade(col, 0.24), shade(col, 0.72), 'l');
    }
    if (!g) continue;
    out += animate ? `<g class="v" style="animation-delay:${Math.round(delay)}ms">${g}</g>` : `<g>${g}</g>`;
  }
  return out;
}

const put = (vox, x, y, z, col, delay = 0) => vox.set(`${x},${y},${z}`, { col, delay });

export function tree(vox, cx, cy, baseZ, trunkH, r, { t0 = 0, step = 1, blossoms = 0.05, seed = 't' } = {}) {
  for (let z = 0; z < trunkH; z++) put(vox, cx, cy, baseZ + z, C.bark, t0 + z * 70 * step);
  const t1 = t0 + trunkH * 70 * step, ccz = baseZ + trunkH + r - 1, R = r + 0.35;
  for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) for (let z = ccz - r; z <= ccz + r; z++) {
    const d = Math.hypot(x - cx, y - cy, (z - ccz) * 1.15);
    if (d > R || rnd(seed, x, y, z) <= (d > R - 1 ? 0.12 : 0)) continue;
    let col = pick(LEAF, seed, 'c', x, y, z);
    if (d > R - 1.2 && rnd(seed, 'b', x, y, z) < blossoms) col = rnd(seed, 'k', x, y) < 0.6 ? C.bloom : C.amber;
    put(vox, x, y, z, col, t1 + d * 110 * step);
  }
  return vox;
}

export function plot(vox, n, { t0 = 0, seed = 'p', flowers = true } = {}) {
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
    put(vox, x, y, 0, C.soil, t0 + (x + y) * 18);
    put(vox, x, y, 1, rnd(seed, x, y) > 0.3 ? '#1f8a4a' : '#25a356', t0 + (x + y) * 18 + 40);
  }
  if (flowers) for (const [x, y, c] of [[1, 7, C.bloom], [8, 2, C.amber], [7, 8, C.bloom]]) if (x < n && y < n) put(vox, x, y, 2, c, 1500 + (x + y) * 25);
  return vox;
}

export function plant(kind, hue) {
  const v = new Map();
  const disc = (z, r, col, c = 2) => { for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) if (Math.hypot(x - c, y - c) <= r) put(v, x, y, z, col); };
  if (kind === 'tree') tree(v, 2, 2, 1, 3, 2, { seed: kind + hue, blossoms: 0 });
  if (kind === 'mushroom') {
    for (let z = 0; z < 3; z++) put(v, 2, 2, 1 + z, '#e4dccb');
    disc(4, 2.3, hue);
    for (let x = 1; x < 4; x++) for (let y = 1; y < 4; y++) put(v, x, y, 5, hue);
    put(v, 1, 3, 5, '#f3ece0'); put(v, 3, 1, 5, '#f3ece0');
  }
  if (kind === 'cactus') {
    for (let z = 0; z < 6; z++) put(v, 2, 2, 1 + z, hue);
    for (let z = 0; z < 3; z++) put(v, 0, 2, 3 + z, hue);
    put(v, 1, 2, 3, hue);
    for (let z = 0; z < 2; z++) put(v, 4, 2, 4 + z, hue);
    put(v, 3, 2, 4, hue); put(v, 2, 2, 7, C.bloom);
  }
  if (kind === 'sunflower') {
    for (let z = 0; z < 4; z++) put(v, 2, 2, 1 + z, '#1f8a4a');
    put(v, 1, 2, 3, '#25a356'); put(v, 3, 2, 2, '#25a356');
    disc(5, 2.3, C.amber); put(v, 2, 2, 6, C.bark);
  }
  if (kind === 'bonsai') {
    for (let z = 0; z < 2; z++) put(v, 2, 2, 1 + z, C.bark);
    put(v, 3, 2, 3, C.bark);
    for (let x = 1; x < 6; x++) for (let y = 0; y < 4; y++) if (Math.hypot(x - 3.5, y - 2) <= 1.9) put(v, x, y, 4, hue);
    for (let x = 0; x < 3; x++) for (let y = 1; y < 4; y++) if (Math.hypot(x - 1, y - 2) <= 1.2) put(v, x, y, 3, hue);
  }
  for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) put(v, x, y, 0, C.soil);
  return v;
}

// ambient glyph rain: columns of code drifting down, brightest at the head
export function rain(W, H, { cols = 20, x0 = 0, x1 = W, seed = 'r', opacity = 0.5, size = 14 } = {}) {
  let out = '';
  const gap = (x1 - x0) / cols;
  for (let i = 0; i < cols; i++) {
    const x = x0 + gap * (i + 0.5) + (rnd(seed, 'jx', i) - 0.5) * gap * 0.5;
    const n = 6 + Math.floor(rnd(seed, 'n', i) * 9);
    const dur = 7 + rnd(seed, 'd', i) * 9;
    const delay = -rnd(seed, 'o', i) * dur;
    let col = '';
    for (let j = 0; j < n; j++) {
      const head = j === n - 1;
      const op = head ? 1 : 0.15 + 0.6 * (j / n);
      col += `<text x="${x.toFixed(1)}" y="${(j * size * 1.25).toFixed(1)}" font-size="${size}" text-anchor="middle" fill="${head ? C.mint : C.phosphor}" fill-opacity="${op.toFixed(2)}">${esc(pick(CIPHER, seed, i, j))}</text>`;
    }
    out += `<g class="rain" style="animation-duration:${dur.toFixed(1)}s;animation-delay:${delay.toFixed(1)}s">${col}</g>`;
  }
  return `<g opacity="${opacity}">${out}</g>`;
}
export const RAIN_CSS = (H) => `.rain{animation:fall linear infinite;transform:translateY(-${H}px)}` +
  `@keyframes fall{from{transform:translateY(-${Math.round(H * 0.6)}px)}to{transform:translateY(${H}px)}}` +
  '@media (prefers-reduced-motion:reduce){.rain{animation:none;transform:none}}';
