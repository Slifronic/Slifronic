// Builds dist/activity.svg and dist/languages.svg from the GitHub API, in Grove v2 colours.
// Runs in the profile Action every day. No dependencies; text is drawn from scripts/glyphs.json
// (outlines made by build_art.py), so no font files are needed or published.
//
// Token: METRICS_TOKEN if the repo has that secret (a read-only token that can see private repos,
// so languages include them), otherwise the Action's own GITHUB_TOKEN (public repos only).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const LOGIN = process.env.PROFILE_LOGIN || 'Slifronic';
const TOKEN = process.env.METRICS_TOKEN || process.env.GITHUB_TOKEN;
// repos whose files aren't code I wrote (asset-library is a catalogue of saved references)
const EXCLUDE = new Set([LOGIN, 'asset-library', `${LOGIN}.github.io`, ...(process.env.EXCLUDE_REPOS || '').split(',').filter(Boolean)]);
const G = JSON.parse(readFileSync(new URL('./glyphs.json', import.meta.url)));

const C = {
  forest: '#0e1d13', line: '#2c3d30', text: '#e4eae2', text2: '#b5beb3', text3: '#8c958a',
  sprout: '#b2cb94', verdant: '#4c7547', canopy: '#29412e', empty: '#1d2f21',
};
// seasons first for the big slices, then the greens; never GitHub's language colours
const SLICE = ['#b2cb94', '#e9b860', '#d88aa2', '#6e9a4f', '#b36139', '#8fae8a', '#3f6f6a'];

async function gql(query, variables) {
  const r = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-stats' },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors));
  return j.data;
}

const data = await gql(`query($login:String!){ user(login:$login){
  contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } }
  repositories(ownerAffiliations:OWNER, isFork:false, first:100){ totalCount nodes { name isPrivate
    languages(first:10, orderBy:{field:SIZE, direction:DESC}){ edges { size node { name } } } } }
  publicRepos: repositories(ownerAffiliations:OWNER, privacy:PUBLIC){ totalCount }
  recent: repositories(ownerAffiliations:OWNER, privacy:PUBLIC, isFork:false, first:6, orderBy:{field:PUSHED_AT, direction:DESC}){
    nodes { name description pushedAt primaryLanguage { name } } }
}}`, { login: LOGIN });
const u = data.user;

// ---------- numbers ----------
const days = u.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
const total = u.contributionsCollection.contributionCalendar.totalContributions;

const sizes = {};
for (const r of u.repositories.nodes) {
  if (EXCLUDE.has(r.name)) continue;
  // every repo counts once, split by its own language mix, so one repo full of saved HTML
  // pages can't drown out everything else
  const repoTotal = r.languages.edges.reduce((s, e) => s + e.size, 0);
  if (!repoTotal) continue;
  for (const e of r.languages.edges) sizes[e.node.name] = (sizes[e.node.name] || 0) + e.size / repoTotal;
}
const sum = Object.values(sizes).reduce((a, b) => a + b, 0) || 1;
let langs = Object.entries(sizes).sort((a, b) => b[1] - a[1]).map(([n, s]) => [G.langs[n] ? n : 'Other', s / sum]);
const merged = {};
for (const [n, p] of langs) merged[n] = (merged[n] || 0) + p;
langs = Object.entries(merged).sort((a, b) => b[1] - a[1]);
const top = langs.slice(0, 5);
const rest = langs.slice(5).reduce((s, [, p]) => s + p, 0);
if (rest > 0.0005) {
  const o = top.findIndex(([n]) => n === 'Other');
  if (o >= 0) top[o][1] += rest; else top.push(['Other', rest]);
}

// ---------- drawing ----------
const glyphRun = (table, s, size, x, y, fill, anchor = 'start') => {
  const k = size / 1000;
  const w = [...s].reduce((a, ch) => a + table[ch].w * k, 0);
  let cx = anchor === 'end' ? x - w : x;
  let out = '';
  for (const ch of s) {
    out += `<path fill="${fill}" transform="translate(${cx.toFixed(1)} ${y}) scale(${k})" d="${table[ch].d}"/>`;
    cx += table[ch].w * k;
  }
  return out;
};
const label = (g, x, y, fill, anchor = 'start') => {
  const tx = anchor === 'end' ? x - g.w : x;
  return `<path fill="${fill}" transform="translate(${tx.toFixed(1)} ${y})" d="${g.d}"/>`;
};
const fmt = (n) => n.toLocaleString('en-US');
const frame = (W, H, body, aria) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${aria}">` +
  `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="4" fill="${C.forest}" stroke="${C.line}"/>${body}</svg>`;

const shade = (hex, f) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const m = f < 1 ? c.map((v) => v * f) : c.map((v) => v + (255 - v) * (f - 1));
  return '#' + m.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SYS = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"`;

// days with a commit, busiest day, contributions by month
const activeDays = days.filter((d) => d.contributionCount > 0).length;
const busiestDay = Math.max(0, ...days.map((d) => d.contributionCount));
const monthTotals = new Map();
for (const d of days) monthTotals.set(d.date.slice(0, 7), (monthTotals.get(d.date.slice(0, 7)) || 0) + d.contributionCount);
const months = [...monthTotals.entries()].slice(-12);

function activity() {
  const W = 480, H = 236;
  let b = label(G.labels.activity, 28, 44, C.text2);
  const cols = [[total, 'contrib'], [activeDays, 'days'], [busiestDay, 'busiest']];
  const colX = [28, 168, 322];
  cols.forEach(([n, key], j) => {
    b += glyphRun(G.digits, fmt(n), 44, colX[j], 100, C.text);
    b += label(G.labels[key], colX[j] + 1, 124, C.text3);
  });
  // a bar per month; the busiest month is picked out in sun
  const max = Math.max(1, ...months.map(([, n]) => n));
  const slot = (W - 56) / months.length, base = 196, hMax = 48;
  months.forEach(([ym, n], j) => {
    const h = n ? Math.max(3, (n / max) * hMax) : 2;
    const fill = n === max && n ? '#e9b860' : n ? '#6e9a4f' : C.empty;
    const x = 28 + j * slot;
    b += `<rect x="${(x + 3).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${(slot - 6).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${fill}"/>`;
    const m = G.labels['m' + (Number(ym.slice(5)) - 1)];
    b += label(m, x + slot / 2 - m.w / 2, 216, n === max && n ? C.text2 : C.text3);
  });
  return frame(W, H, b, `${fmt(total)} contributions in the past year, ${activeDays} days with a commit, ${busiestDay} on the busiest day`);
}

// "Every day, in green": the contribution calendar as voxel blocks, one per day
function heatmap() {
  const W = 960, H = 256;
  let b = label(G.labels.every, 28, 44, C.text2);
  const nz = days.map((d) => d.contributionCount).filter(Boolean).sort((x, y) => x - y);
  const q = (p) => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] || 1;
  const cuts = [q(0.25), q(0.5), q(0.75)];
  const level = (n) => (n === 0 ? 0 : n <= cuts[0] ? 1 : n <= cuts[1] ? 2 : n <= cuts[2] ? 3 : 4);
  const RAMP = ['#1d2f21', '#3f6a3f', '#5d8d3d', '#8fb478', '#b2cb94'];
  const HT = [1.5, 10, 18, 27, 36];
  // top face: cw wide, (dx, dy) deep; rows step back by (rx, ry), leaving a gap between rows
  const cw = 12.4, gap = 2.6, dx = 3.6, dy = 8.4, rx = 4.6, ry = 11.6;
  const weeks = u.contributionsCollection.contributionCalendar.weeks;
  const x0 = 28 + 7 * rx, y0 = 114;
  const cube = (gx, gy, h, col, cls) => {
    const top = `${gx},${gy - h} ${gx + cw},${gy - h} ${gx + cw - dx},${gy + dy - h} ${gx - dx},${gy + dy - h}`;
    const front = `${gx - dx},${gy + dy - h} ${gx + cw - dx},${gy + dy - h} ${gx + cw - dx},${gy + dy} ${gx - dx},${gy + dy}`;
    const side = `${gx + cw - dx},${gy + dy - h} ${gx + cw},${gy - h} ${gx + cw},${gy} ${gx + cw - dx},${gy + dy}`;
    return `<g${cls}><polygon fill="${shade(col, 0.6)}" points="${side}"/><polygon fill="${shade(col, 0.78)}" points="${front}"/><polygon fill="${shade(col, 1.08)}" points="${top}"/></g>`;
  };
  for (let d = 0; d < 7; d++) {
    weeks.forEach((w, wi) => {
      const day = w.contributionDays.find((x) => new Date(x.date + 'T00:00:00Z').getUTCDay() === d);
      if (!day) return;
      const lv = level(day.contributionCount);
      const gx = +(x0 + wi * (cw + gap) - d * rx).toFixed(1), gy = +(y0 + d * ry).toFixed(1);
      // blocks rise once, column by column, when the image first loads
      const cls = lv ? ` class="v" style="animation-delay:${Math.round(wi * 14 + d * 6)}ms"` : '';
      b += cube(gx, gy, HT[lv], RAMP[lv], cls);
    });
  }
  // legend
  const lx = W - 28 - 5 * 18 - G.labels.more.w - 8;
  b += label(G.labels.less, lx - G.labels.less.w - 8, 228, C.text3);
  RAMP.forEach((c, j) => { b += `<rect x="${lx + j * 18}" y="217" width="12" height="12" rx="2" fill="${c}"/>`; });
  b += label(G.labels.more, lx + 5 * 18 + 2, 228, C.text3);
  b += label(G.labels.refreshed, 28, 228, C.text3);
  const style = '<style>.v{opacity:0;animation:rise .5s cubic-bezier(.23,1,.32,1) forwards}@keyframes rise{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.v{animation:none;opacity:1}}</style>';
  return frame(W, H, style + b, `Contribution calendar for the past year: ${activeDays} days with a commit`);
}

// "What I'm coding": the three public repos pushed most recently
function coding() {
  const W = 960, H = 148, gap = 16, tw = (W - 2 * gap) / 3;
  // repos without a GitHub description borrow the line from the project cards
  const FALLBACK = { 'org-draft': 'The Org System: the member program and dashboard De Anza PBL runs on.' };
  const repos = u.recent.nodes.filter((r) => !EXCLUDE.has(r.name)).slice(0, 3)
    .map((r) => ({ ...r, description: r.description || FALLBACK[r.name] || null }));
  const ago = (iso) => {
    const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
    return d <= 0 ? 'pushed today' : d === 1 ? 'pushed yesterday' : d < 30 ? `pushed ${d} days ago` : `pushed ${Math.round(d / 30)} mo ago`;
  };
  const wrap = (s, size, maxW, lines = 2) => {
    const words = (s || 'No description yet.').split(/\s+/); const out = ['']; const cw = size * 0.53;
    for (const w of words) {
      const cur = out[out.length - 1];
      if ((cur + ' ' + w).trim().length * cw > maxW) { if (out.length === lines) { out[out.length - 1] = cur.replace(/[\s,.;:]*$/, '') + '…'; return out; } out.push(w); } else out[out.length - 1] = (cur + ' ' + w).trim();
    }
    return out;
  };
  let b = '';
  repos.forEach((r, j) => {
    const x = j * (tw + gap);
    b += `<rect x="${(x + 0.5).toFixed(1)}" y=".5" width="${(tw - 1).toFixed(1)}" height="${H - 1}" rx="4" fill="${C.forest}" stroke="${C.line}"/>`;
    b += `<rect x="${(x + 24).toFixed(1)}" y="30" width="8" height="8" rx="1" fill="${C.sprout}"/>`;
    b += `<text x="${(x + 40).toFixed(1)}" y="39" ${SYS} font-size="17" font-weight="600" fill="${C.text}">${esc(r.name)}</text>`;
    wrap(r.description, 14, tw - 48).forEach((ln, k) => {
      b += `<text x="${(x + 24).toFixed(1)}" y="${70 + k * 20}" ${SYS} font-size="14" fill="${C.text2}">${esc(ln)}</text>`;
    });
    const meta = [r.primaryLanguage?.name, ago(r.pushedAt)].filter(Boolean).join(', ');
    b += `<text x="${(x + 24).toFixed(1)}" y="124" ${SYS} font-size="13" fill="${C.text3}">${esc(meta)}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Recently pushed: ${esc(repos.map((r) => r.name).join(', '))}">${b}</svg>`;
}

function languages() {
  const W = 480, H = 236;
  let b = label(G.labels.langs, 28, 44, C.text2);
  // stacked bar
  let x = 28; const bw = W - 56;
  top.forEach(([, p], j) => {
    const w = Math.max(2, p * bw);
    b += `<rect x="${x.toFixed(1)}" y="64" width="${Math.max(0, w - 2).toFixed(1)}" height="12" rx="2" fill="${SLICE[j % SLICE.length]}"/>`;
    x += w;
  });
  // legend, two columns
  top.forEach(([n, p], j) => {
    const cx = j < 3 ? 28 : 256, cy = 118 + (j % 3) * 30;
    b += `<rect x="${cx}" y="${cy - 10}" width="10" height="10" rx="2" fill="${SLICE[j % SLICE.length]}"/>`;
    b += label(G.langs[n], cx + 20, cy, C.text);
    const pct = (p * 100).toFixed(p >= 0.1 ? 0 : 1) + '%';
    b += glyphRun(G.small, pct, 15, cx + 196, cy, C.text3, 'end');
  });
  b += label(G.labels.updated, 28, 208, C.text3);
  return frame(W, H, b, 'Languages: ' + top.map(([n, p]) => `${n} ${(p * 100).toFixed(1)}%`).join(', '));
}

mkdirSync('dist', { recursive: true });
writeFileSync('dist/activity.svg', activity());
writeFileSync('dist/languages.svg', languages());
writeFileSync('dist/heatmap.svg', heatmap());
writeFileSync('dist/coding.svg', coding());
console.log({ total, activeDays, busiestDay, recent: u.recent.nodes.map((r) => r.name).join(','), top: top.map(([n, p]) => `${n} ${(p * 100).toFixed(1)}%`), token: process.env.METRICS_TOKEN ? 'METRICS_TOKEN' : 'GITHUB_TOKEN' });
