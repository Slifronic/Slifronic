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
const EXCLUDE = new Set([LOGIN, 'asset-library', ...(process.env.EXCLUDE_REPOS || '').split(',').filter(Boolean)]);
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
}}`, { login: LOGIN });
const u = data.user;

// ---------- numbers ----------
const days = u.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
const total = u.contributionsCollection.contributionCalendar.totalContributions;
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
let i = days.length - 1, current = 0;
if (days[i]?.contributionCount === 0) i--; // today isn't over yet
for (; i >= 0 && days[i].contributionCount > 0; i--) current++;
const weeks = u.contributionsCollection.contributionCalendar.weeks.map((w) => w.contributionDays.reduce((s, d) => s + d.contributionCount, 0));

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

function activity() {
  const W = 480, H = 236;
  let b = label(G.labels.activity, 28, 44, C.text2);
  // streaks stay out of the card: steady weekly work reads better than a short daily run
  const activeDays = days.filter((d) => d.contributionCount > 0).length;
  const bestWeek = Math.max(0, ...weeks);
  const cols = [[total, 'contrib'], [activeDays, 'current'], [bestWeek, 'longest']];
  const colX = [28, 170, 312];
  cols.forEach(([n, key], j) => {
    b += glyphRun(G.digits, fmt(n), 44, colX[j], 102, C.text);
    b += label(G.labels[key], colX[j] + 1, 126, C.text3);
  });
  // one bar per week of the past year
  const max = Math.max(1, ...weeks);
  const bw = (W - 56) / weeks.length;
  const base = 208, hMax = 56;
  weeks.forEach((n, j) => {
    const h = n ? Math.max(3, (n / max) * hMax) : 2;
    const fill = n ? (n / max > 0.5 ? C.sprout : '#6e9a4f') : C.empty;
    b += `<rect x="${(28 + j * bw).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${(bw - 1.5).toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="${fill}"/>`;
  });
  return frame(W, H, b, `${fmt(total)} contributions in the past year, ${activeDays} days with commits, ${bestWeek} in my busiest week`);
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
console.log({ total, current, longest, top: top.map(([n, p]) => `${n} ${(p * 100).toFixed(1)}%`), token: process.env.METRICS_TOKEN ? 'METRICS_TOKEN' : 'GITHUB_TOKEN' });
