// Builds the live stats in dist/ (activity, languages, heatmap, coding) from the GitHub API, in the
// Cipher Grove theme. Runs in the profile Action every day; no dependencies.
//
// Token: METRICS_TOKEN if the repo has that secret (a read-only token that can see private repos,
// so languages include them), otherwise the Action's own GITHUB_TOKEN (public repos only).
import { writeFileSync, mkdirSync } from 'node:fs';
import { C, RAMP, svg, t, esc, shade, pick, CIPHER, GROW_CSS } from './theme.mjs';

const LOGIN = process.env.PROFILE_LOGIN || 'Slifronic';
const TOKEN = process.env.METRICS_TOKEN || process.env.GITHUB_TOKEN;
// repos whose files aren't code I wrote (asset-library is a catalogue of saved references)
const EXCLUDE = new Set([LOGIN, 'asset-library', `${LOGIN}.github.io`, ...(process.env.EXCLUDE_REPOS || '').split(',').filter(Boolean)]);
// language slices: phosphor first, then the warm mark, then deeper greens
const SLICE = ['#3cff86', '#ffd166', '#7dffa8', '#1f9a4f', '#ff8fb1', '#5a9e72'];
const MONO = 0.6;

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
  repositories(ownerAffiliations:OWNER, isFork:false, first:100){ nodes { name
    languages(first:10, orderBy:{field:SIZE, direction:DESC}){ edges { size node { name } } } } }
  recent: repositories(ownerAffiliations:OWNER, privacy:PUBLIC, isFork:false, first:6, orderBy:{field:PUSHED_AT, direction:DESC}){
    nodes { name description pushedAt primaryLanguage { name } } }
}}`, { login: LOGIN });
const u = data.user;

// ---------- numbers ----------
const weeks = u.contributionsCollection.contributionCalendar.weeks;
const days = weeks.flatMap((w) => w.contributionDays);
const total = u.contributionsCollection.contributionCalendar.totalContributions;
const activeDays = days.filter((d) => d.contributionCount > 0).length;
const busiestDay = Math.max(0, ...days.map((d) => d.contributionCount));
const monthTotals = new Map();
for (const d of days) monthTotals.set(d.date.slice(0, 7), (monthTotals.get(d.date.slice(0, 7)) || 0) + d.contributionCount);
const months = [...monthTotals.entries()].slice(-12);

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
const langs = Object.entries(sizes).sort((a, b) => b[1] - a[1]).map(([n, s]) => [n, s / sum]);
const top = langs.slice(0, 5);
const rest = langs.slice(5).reduce((s, [, p]) => s + p, 0);
if (rest > 0.0005) top.push(['Other', rest]);

const fmt = (n) => n.toLocaleString('en-US');
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

// ---------- cards ----------
function activity() {
  const W = 480, H = 236;
  let b = t(28, 42, '// last 12 months', { size: 14, fill: C.text3 });
  [[total, 'contributions', 28], [activeDays, 'days w/ commit', 176], [busiestDay, 'busiest day', 330]].forEach(([n, l, x]) => {
    b += t(x, 96, fmt(n), { size: 42, weight: 600, fill: C.text, ls: -1.5 });
    b += t(x + 1, 120, l, { size: 13, fill: C.text3 });
  });
  const max = Math.max(1, ...months.map(([, n]) => n));
  const slot = (W - 56) / months.length, base = 192, hMax = 46;
  months.forEach(([ym, n], j) => {
    const x = 28 + j * slot, top = n === max && n;
    // each month is a stack of small code cells, so the bars read as "built from code"
    const cells = n ? Math.max(1, Math.round((n / max) * (hMax / 6))) : 0;
    for (let c = 0; c < cells; c++) {
      b += `<rect x="${(x + 4).toFixed(1)}" y="${base - (c + 1) * 6 + 1}" width="${(slot - 8).toFixed(1)}" height="5" rx="1" fill="${top ? C.amber : c === cells - 1 ? C.phosphor : '#1f9a4f'}"/>`;
    }
    if (!cells) b += `<rect x="${(x + 4).toFixed(1)}" y="${base - 2}" width="${(slot - 8).toFixed(1)}" height="2" rx="1" fill="#0f2a1a"/>`;
    b += t(x + slot / 2, 212, MON[Number(ym.slice(5)) - 1].toLowerCase(), { size: 11.5, fill: top ? C.amber : C.text3, anchor: 'middle' });
  });
  return svg(W, H, b, `${fmt(total)} contributions in the past year, ${activeDays} days with a commit, ${busiestDay} on the busiest day`);
}

function languages() {
  const W = 480, H = 236;
  let b = t(28, 42, '// languages across my repos', { size: 14, fill: C.text3 });
  // the bar is 40 cipher cells, coloured by share
  const N = 40, cw = (W - 56) / N;
  let acc = 0, li = 0;
  for (let i = 0; i < N; i++) {
    while (li < top.length - 1 && (i + 0.5) / N > acc + top[li][1]) { acc += top[li][1]; li++; }
    b += `<rect x="${(28 + i * cw).toFixed(1)}" y="60" width="${(cw - 2).toFixed(1)}" height="14" rx="1.5" fill="${SLICE[li % SLICE.length]}"/>`;
  }
  top.forEach(([n, p], j) => {
    const cx = j < 3 ? 28 : 256, cy = 114 + (j % 3) * 30;
    b += `<rect x="${cx}" y="${cy - 10}" width="10" height="10" rx="1.5" fill="${SLICE[j % SLICE.length]}"/>`;
    b += t(cx + 20, cy, n.toLowerCase(), { size: 14, fill: C.text });
    b += t(cx + 196, cy, (p * 100).toFixed(p >= 0.1 ? 0 : 1) + '%', { size: 14, fill: C.text3, anchor: 'end' });
  });
  b += t(28, 208, '$ updated daily by a github action', { size: 12, fill: C.text3 });
  return svg(W, H, b, 'Languages: ' + top.map(([n, p]) => `${n} ${(p * 100).toFixed(1)}%`).join(', '));
}

// "Every day, in green": the contribution calendar as code-lit blocks, one per day
function heatmap() {
  const W = 960, H = 256;
  let b = t(28, 42, '// every day, in green', { size: 14, fill: C.text3 });
  const nz = days.map((d) => d.contributionCount).filter(Boolean).sort((x, y) => x - y);
  const q = (p) => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] || 1;
  const cuts = [q(0.25), q(0.5), q(0.75)];
  const level = (n) => (n === 0 ? 0 : n <= cuts[0] ? 1 : n <= cuts[1] ? 2 : n <= cuts[2] ? 3 : 4);
  const HT = [1.5, 10, 18, 27, 36];
  const cw = 12.4, gap = 2.6, dx = 3.6, dy = 8.4, rx = 4.6, ry = 11.6;
  const x0 = 28 + 7 * rx, y0 = 114;
  const cube = (gx, gy, h, col, glyph) => {
    const top = `${gx},${gy - h} ${gx + cw},${gy - h} ${gx + cw - dx},${gy + dy - h} ${gx - dx},${gy + dy - h}`;
    const front = `${gx - dx},${gy + dy - h} ${gx + cw - dx},${gy + dy - h} ${gx + cw - dx},${gy + dy} ${gx - dx},${gy + dy}`;
    const side = `${gx + cw - dx},${gy + dy - h} ${gx + cw},${gy - h} ${gx + cw},${gy} ${gx + cw - dx},${gy + dy}`;
    let s = `<polygon fill="${shade(col, 0.35)}" points="${side}"/><polygon fill="${shade(col, 0.5)}" points="${front}"/><polygon fill="${shade(col, 0.85)}" points="${top}"/>`;
    if (glyph && h > 6) s += `<text x="${(gx + cw / 2 - dx).toFixed(1)}" y="${(gy + dy - h / 2 + 3.5).toFixed(1)}" font-size="9" font-weight="600" text-anchor="middle" fill="${shade(col, 1.2)}">${esc(glyph)}</text>`;
    return s;
  };
  for (let d = 0; d < 7; d++) {
    weeks.forEach((w, wi) => {
      const day = w.contributionDays.find((x) => new Date(x.date + 'T00:00:00Z').getUTCDay() === d);
      if (!day) return;
      const lv = level(day.contributionCount);
      const gx = +(x0 + wi * (cw + gap) - d * rx).toFixed(1), gy = +(y0 + d * ry).toFixed(1);
      const g = cube(gx, gy, HT[lv], RAMP[lv], lv ? pick(CIPHER, 'h', day.date) : '');
      b += lv ? `<g class="v" style="animation-delay:${Math.round(wi * 14 + d * 6)}ms">${g}</g>` : g;
    });
  }
  const lx = W - 28 - 5 * 18 - 4 * 7.8 - 8;
  b += t(lx - 8, 228, 'less', { size: 12, fill: C.text3, anchor: 'end' });
  RAMP.forEach((c, j) => { b += `<rect x="${lx + j * 18}" y="217" width="12" height="12" rx="1.5" fill="${j ? c : '#123522'}"/>`; });
  b += t(lx + 5 * 18 + 2, 228, 'more', { size: 12, fill: C.text3 });
  b += t(28, 228, 'one block per day. taller = more commits.', { size: 12, fill: C.text3 });
  return svg(W, H, b, `Contribution calendar for the past year: ${activeDays} days with a commit`, { style: GROW_CSS });
}

// "What I'm coding": the three public repos pushed most recently
function coding() {
  const W = 960, H = 148, gap = 16, tw = (W - 2 * gap) / 3;
  // repos without a GitHub description borrow the line from the project cards
  const FALLBACK = { 'org-draft': 'The Org System: the member program and dashboard De Anza PBL runs on.' };
  const repos = u.recent.nodes.filter((r) => !EXCLUDE.has(r.name)).slice(0, 3)
    .map((r) => ({ ...r, description: r.description || FALLBACK[r.name] || 'No description yet.' }));
  const ago = (iso) => {
    const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
    return d <= 0 ? 'pushed today' : d === 1 ? 'pushed yesterday' : d < 30 ? `pushed ${d}d ago` : `pushed ${Math.round(d / 30)}mo ago`;
  };
  const wrap = (s, size, maxW, lines = 2) => {
    const max = Math.floor(maxW / (size * MONO)); const out = [''];
    for (const w of s.split(/\s+/)) {
      const cur = out[out.length - 1];
      if ((cur ? cur + ' ' + w : w).length > max) {
        if (out.length === lines) { out[out.length - 1] = cur.slice(0, max - 1).replace(/[\s,.;:]*$/, '') + '…'; return out; }
        out.push(w);
      } else out[out.length - 1] = cur ? cur + ' ' + w : w;
    }
    return out;
  };
  let b = '';
  repos.forEach((r, j) => {
    const x = j * (tw + gap);
    b += `<rect x="${(x + 0.5).toFixed(1)}" y=".5" width="${(tw - 1).toFixed(1)}" height="${H - 1}" rx="6" fill="${C.card}" stroke="${C.line}"/>`;
    b += t(x + 24, 38, '>', { size: 16, fill: C.phosphor, weight: 600 });
    b += t(x + 40, 38, r.name.length > 24 ? r.name.slice(0, 23) + '…' : r.name, { size: 16, fill: C.text, weight: 600 });
    wrap(r.description, 13, tw - 48).forEach((ln, k) => { b += t(x + 24, 70 + k * 19, ln, { size: 13, fill: C.text2 }); });
    b += t(x + 24, 124, [r.primaryLanguage?.name?.toLowerCase(), ago(r.pushedAt)].filter(Boolean).join(' / '), { size: 12, fill: C.text3 });
  });
  return svg(W, H, b, `Recently pushed: ${repos.map((r) => r.name).join(', ')}`, { bg: null });
}

mkdirSync('dist', { recursive: true });
writeFileSync('dist/activity.svg', activity());
writeFileSync('dist/languages.svg', languages());
writeFileSync('dist/heatmap.svg', heatmap());
writeFileSync('dist/coding.svg', coding());
console.log({ total, activeDays, busiestDay, top: top.map(([n, p]) => `${n} ${(p * 100).toFixed(1)}%`), token: process.env.METRICS_TOKEN ? 'METRICS_TOKEN' : 'GITHUB_TOKEN' });
