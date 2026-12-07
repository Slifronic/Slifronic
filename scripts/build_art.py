"""Builds the static profile art: the banner, the project cards and the digit outlines the
stats Action uses. Text is drawn as outlines (Gambetta + Switzer from the portfolio repo), so the
images look the same everywhere and no font files are published.

Run locally:  uv run --with fonttools --with brotli --with uharfbuzz scripts/build_art.py
"""
import io, json, math, os, hashlib
from pathlib import Path
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = Path(__file__).resolve().parent.parent
FONTS = Path(os.environ.get("FONT_DIR", Path.home() / "Projects/bryant-portfolio/assets/fg/fonts"))

# Grove v2, forest side
FOREST, FOREST2, CANOPY = "#0e1d13", "#1d2f21", "#29412e"
VERDANT, SPROUT = "#4c7547", "#b2cb94"
TEXT, TEXT2, TEXT3, LINE = "#e4eae2", "#b5beb3", "#8c958a", "#2c3d30"
SUN, BLOOM, CLAY = "#e9b860", "#d88aa2", "#b36139"


class Face:
    def __init__(self, file):
        tt = TTFont(FONTS / file)
        tt.flavor = None
        buf = io.BytesIO(); tt.save(buf)
        self.tt = TTFont(io.BytesIO(buf.getvalue()))
        self.hb = hb.Font(hb.Face(hb.Blob(buf.getvalue())))
        self.upem = self.tt["head"].unitsPerEm
        self.gs = self.tt.getGlyphSet()
        self.order = self.tt.getGlyphOrder()

    def run(self, text, size, x, y, track=0.0, anchor="start"):
        """Shape text with HarfBuzz (kerning, ligatures) and return (path d, advance width)."""
        buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties()
        hb.shape(self.hb, buf, {"kern": True, "liga": True})
        k = size / self.upem
        width = sum(p.x_advance for p in buf.glyph_positions) * k + track * size * (len(text) - 1)
        if anchor == "end": x -= width
        if anchor == "middle": x -= width / 2
        pen = SVGPathPen(self.gs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
        cx = x
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
            name = self.order[info.codepoint]
            t = TransformPen(pen, (k, 0, 0, -k, cx + pos.x_offset * k, y - pos.y_offset * k))
            self.gs[name].draw(t)
            cx += pos.x_advance * k + track * size
        return pen.getCommands(), width


GAMBETTA = Face("gambetta-500-normal.woff2")
GAMBETTA_REG = Face("gambetta-400-normal.woff2")
SWITZER = Face("switzer-400-normal.woff2")
SWITZER_MED = Face("switzer-500-normal.woff2")


def text(face, s, size, x, y, fill, **kw):
    d, w = face.run(s, size, x, y, **kw)
    return f'<path fill="{fill}" d="{d}"/>', w


# ---------- voxels ----------
def shade(hex_, f):
    r, g, b = (int(hex_[i:i + 2], 16) for i in (1, 3, 5))
    mix = (lambda c: round(c * f)) if f < 1 else (lambda c: round(c + (255 - c) * (f - 1)))
    return "#%02x%02x%02x" % tuple(max(0, min(255, mix(c))) for c in (r, g, b))


def voxels_svg(vox, s, ox, oy, animate=True):
    """vox: dict (x,y,z) -> (colour, delay_ms). Isometric, painter-sorted, hidden faces culled."""
    a, b = s * math.sqrt(3) / 2, s / 2
    P = lambda x, y, z: (ox + (x - y) * a, oy + (x + y) * b - z * s)
    pts = lambda *ps: " ".join(f"{px:.1f},{py:.1f}" for px, py in ps)
    out = []
    for (x, y, z) in sorted(vox, key=lambda v: (v[0] + v[1] + v[2], v[2])):
        col, delay = vox[(x, y, z)]
        faces = []
        if (x, y, z + 1) not in vox:
            faces.append((shade(col, 1.12), pts(P(x, y, z + 1), P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1))))
        if (x + 1, y, z) not in vox:
            faces.append((shade(col, 0.82), pts(P(x + 1, y, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1))))
        if (x, y + 1, z) not in vox:
            faces.append((shade(col, 0.64), pts(P(x, y + 1, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1))))
        if not faces:
            continue
        polys = "".join(f'<polygon fill="{c}" stroke="{c}" stroke-width=".6" stroke-linejoin="round" points="{p}"/>' for c, p in faces)
        style = f' class="v" style="animation-delay:{delay}ms"' if animate else ""
        out.append(f"<g{style}>{polys}</g>")
    return "".join(out)


def rnd(*k):
    return int(hashlib.md5(repr(k).encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


LEAVES = ["#4c7547", "#5d8d3d", "#6e9a4f", "#7fae5c"]


def tree(cx, cy, base_z, trunk_h, r, t0=0, step=1.0, blossoms=0.04, seed="t"):
    """A round-crowned voxel tree. Returns voxel dict with growth delays (trunk up, crown outward)."""
    vox = {}
    for z in range(trunk_h):
        vox[(cx, cy, base_z + z)] = ("#6b4b34", t0 + z * 70 * step)
    t1 = t0 + trunk_h * 70 * step
    ccz = base_z + trunk_h + r - 1
    R = r + 0.35
    for x in range(cx - r, cx + r + 1):
        for y in range(cy - r, cy + r + 1):
            for z in range(ccz - r, ccz + r + 1):
                d = math.dist((x, y, z * 1.15), (cx, cy, ccz * 1.15))
                if d <= R and rnd(seed, x, y, z) > (0.12 if d > R - 1 else 0):
                    leaf = LEAVES[int(rnd(seed, "c", x, y, z) * len(LEAVES))]
                    if d > R - 1.2 and rnd(seed, "b", x, y, z) < blossoms:
                        leaf = BLOOM if rnd(seed, "k", x, y) < 0.6 else SUN
                    vox[(x, y, z)] = (leaf, t1 + d * 110 * step)
    return vox


def plot(n, t0=0, seed="p", flowers=True):
    vox = {}
    for x in range(n):
        for y in range(n):
            vox[(x, y, 0)] = ("#5a3e2b", t0 + (x + y) * 18)
            vox[(x, y, 1)] = ("#5d8d3d" if rnd(seed, x, y) > 0.3 else "#6e9a4f", t0 + (x + y) * 18 + 40)
    if flowers:
        for (x, y), c in [((1, 7), BLOOM), ((8, 2), SUN), ((7, 8), BLOOM)]:
            if x < n and y < n:
                vox[(x, y, 2)] = (c, 1500 + (x + y) * 25)
    return vox


ANIM = """<style>
.v{opacity:0;animation:grow .6s cubic-bezier(.23,1,.32,1) forwards}
@keyframes grow{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.v{animation:none;opacity:1}}
</style>"""


# ---------- banner ----------
def banner():
    W, H = 1200, 320
    parts = [f'<rect width="{W}" height="{H}" rx="6" fill="{FOREST}"/>']
    # a soft ground line under the plot so it doesn't float
    name, _ = text(GAMBETTA, "Bryant Vo", 84, 72, 150, TEXT, track=-0.025)
    l1, _ = text(SWITZER, "I build the tools my clubs and teams run on:", 25, 74, 202, TEXT2)
    l2, _ = text(SWITZER, "web apps, Mac apps, bots and the odd voxel tree.", 25, 74, 238, TEXT2)
    url, uw = text(SWITZER_MED, "bryantvo.me", 20, 74, 282, SPROUT, track=0.01)
    where, _ = text(SWITZER, "De Anza College, Cupertino", 20, 74 + uw + 20, 282, TEXT3)
    parts += [name, l1, l2, url, where]

    vox = plot(10, t0=0, seed="banner")
    vox.update(tree(5, 5, 2, 5, 4, t0=320, seed="banner"))
    parts.append(voxels_svg(vox, 11, 960, 150))
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" '
           f'aria-label="Bryant Vo. I build the tools my clubs and teams run on.">{ANIM}{"".join(parts)}</svg>')
    (ROOT / "assets/banner.svg").write_text(svg)


# ---------- project cards ----------
def plant_glyph(kind, hue):
    v = {}
    if kind == "tree":
        v.update(tree(2, 2, 1, 3, 2, seed=kind + hue, blossoms=0))
    elif kind == "mushroom":
        for z in range(3): v[(2, 2, 1 + z)] = ("#e4dccb", 0)
        for x in range(5):
            for y in range(5):
                if math.dist((x, y), (2, 2)) <= 2.3: v[(x, y, 4)] = (hue, 0)
        for x in range(1, 4):
            for y in range(1, 4): v[(x, y, 5)] = (hue, 0)
        for p in [(1, 3, 5), (3, 1, 5)]: v[p] = ("#f3ece0", 0)
    elif kind == "cactus":
        for z in range(6): v[(2, 2, 1 + z)] = (hue, 0)
        for z in range(3): v[(0, 2, 3 + z)] = (hue, 0)
        v[(1, 2, 3)] = (hue, 0)
        for z in range(2): v[(4, 2, 4 + z)] = (hue, 0)
        v[(3, 2, 4)] = (hue, 0)
        v[(2, 2, 7)] = (BLOOM, 0)
    elif kind == "sunflower":
        for z in range(4): v[(2, 2, 1 + z)] = ("#5d8d3d", 0)
        v[(1, 2, 3)] = ("#6e9a4f", 0); v[(3, 2, 2)] = ("#6e9a4f", 0)
        for x in range(5):
            for y in range(5):
                if math.dist((x, y), (2, 2)) <= 2.3: v[(x, y, 5)] = (SUN, 0)
        v[(2, 2, 6)] = ("#6b4b34", 0)
    elif kind == "bonsai":
        for z in range(2): v[(2, 2, 1 + z)] = ("#6b4b34", 0)
        v[(3, 2, 3)] = ("#6b4b34", 0)
        for x in range(1, 6):
            for y in range(0, 4):
                if math.dist((x, y), (3.5, 2)) <= 1.9: v[(x, y, 4)] = (hue, 0)
        for x in range(0, 3):
            for y in range(1, 4):
                if math.dist((x, y), (1, 2)) <= 1.2: v[(x, y, 3)] = (hue, 0)
    elif kind == "seedling":
        for z in range(3): v[(2, 2, 1 + z)] = ("#6e9a4f", 0)
        v[(1, 2, 4)] = (hue, 0); v[(0, 2, 4)] = (hue, 0); v[(3, 2, 4)] = (hue, 0); v[(4, 2, 5)] = (hue, 0)
        v[(2, 2, 4)] = (hue, 0)
    for x in range(5):
        for y in range(5):
            v[(x, y, 0)] = ("#5a3e2b", 0)
    return v


PROJECTS = [
    # id, name, two short lines, stack, plant, hue
    ("sycamore-live", "SycaMore Live", ["Volunteer hours a school can check.", "Rebuilt at Cal Hacks 13.0."],
     "Next.js · Postgres · three.js", "tree", "#6e9a4f"),
    ("org-system", "The Org System", ["The member program and dashboard", "De Anza PBL runs on."],
     "JavaScript · Apps Script · Sheets", "sunflower", "#e7b75a"),
    ("open-rooms", "Open Rooms", ["A 3D map of De Anza's free", "classrooms, now or every week."],
     "three.js · OpenStreetMap", "bonsai", "#6e9a4f"),
    ("magic-tree", "Magic Tree", ["A 3D tree whose plot is a", "scannable QR code. MIT licensed."],
     "React · three.js", "tree", "#5d8d3d"),
    ("mycelium", "Mycelium", ["Finds the deadlines hiding in", "your messages. Stays on your Mac."],
     "Python · macOS · local-first", "mushroom", "#c98a5b"),
    ("infathomreel", "InfathomReel", ["DM it an Instagram Reel and it", "fact-checks the tool it names."],
     "Next.js · Instagram API · Gemini", "cactus", "#6a9a5b"),
]


def card(pid, name, lines, stack, kind, hue):
    W, H = 480, 168
    parts = [f'<rect x=".5" y=".5" width="{W-1}" height="{H-1}" rx="4" fill="{FOREST}" stroke="{LINE}"/>']
    parts.append(voxels_svg(plant_glyph(kind, hue), 9, 410, 92, animate=False))
    t, w = text(GAMBETTA, name, 28, 28, 52, TEXT, track=-0.015)
    parts.append(t)
    for i, ln in enumerate(lines):
        t, w = text(SWITZER, ln, 18, 28, 90 + i * 25, TEXT2)
        assert w < 352, (pid, ln, w)
        parts.append(t)
    t, _ = text(SWITZER, stack.replace(" · ", ", "), 16, 28, 146, TEXT3)
    parts.append(t)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" '
           f'aria-label="{name}: {" ".join(lines)}">{"".join(parts)}</svg>')
    (ROOT / f"assets/cards/{pid}.svg").write_text(svg)


# ---------- outlines for the stats Action ----------
def glyph_table():
    """Fixed label strings and digit glyphs, as outlines, so the Action never needs font files."""
    k = 1 / GAMBETTA_REG.upem
    digits = {}
    for ch in "0123456789,+/ ":
        d, w = GAMBETTA_REG.run(ch, 1000, 0, 0)
        digits[ch] = {"d": d, "w": round(w, 1)}
    labels = {}
    for key, (face, s, size) in {
        "contrib": (SWITZER, "contributions", 15),
        "days": (SWITZER, "days with a commit", 15),
        "busiest": (SWITZER, "on my busiest day", 15),
        "activity": (SWITZER_MED, "My last 12 months on GitHub", 17),
        "langs": (SWITZER_MED, "Languages across my repos", 17),
        "updated": (SWITZER, "Updated daily by a GitHub Action", 13),
        "every": (SWITZER_MED, "Every day, in green", 17),
        "refreshed": (SWITZER, "One block per day. Taller means more commits.", 13),
        "less": (SWITZER, "less", 13),
        "more": (SWITZER, "more", 13),
        **{f"m{i}": (SWITZER, m, 13) for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())},
    }.items():
        d, w = face.run(s, size, 0, 0)
        labels[key] = {"d": d, "w": round(w, 1)}
    langs = {}
    for name in LANGS:
        d, w = SWITZER.run(name, 15, 0, 0)
        langs[name] = {"d": d, "w": round(w, 1)}
    small = {}
    for ch in "0123456789.%":
        d, w = SWITZER.run(ch, 1000, 0, 0)
        small[ch] = {"d": d, "w": round(w, 1)}
    (ROOT / "scripts/glyphs.json").write_text(json.dumps({"digits": digits, "small": small, "labels": labels, "langs": langs}))


LANGS = ["JavaScript", "TypeScript", "Python", "HTML", "CSS", "Swift", "Shell", "Go", "Rust", "Java", "Kotlin",
         "C++", "C", "C#", "Ruby", "PHP", "Jupyter Notebook", "Vue", "Svelte", "Astro", "SCSS", "MDX", "Dockerfile",
         "PLpgSQL", "Objective-C", "Lua", "Dart", "Other"]


# ---------- stat tiles (from the "one prompt" GitHub reel: three bold blocks) ----------
TILES = [
    ("Compete", "2nd in the nation", "FBLA, Entrepreneurship", VERDANT, "#fafcfa", "#f3f7f3"),
    ("Lead", "100+ members", "run on the Org System I built", SPROUT, FOREST, "#29412e"),
    ("Serve", "Eagle Scout", "Earned in 2025", CANOPY, TEXT, TEXT2),
]


def tiles():
    W, H, gap = 960, 176, 16
    tw = (W - 2 * gap) / 3
    parts = []
    for i, (kicker, big, small, fill, ink, ink2) in enumerate(TILES):
        x = i * (tw + gap)
        parts.append(f'<rect x="{x:.1f}" y="0" width="{tw:.1f}" height="{H}" rx="4" fill="{fill}"/>')
        t, _ = text(SWITZER_MED, kicker, 16, x + 24, 40, ink2)
        parts.append(t)
        t, w = text(GAMBETTA, big, 36, x + 24, 104, ink, track=-0.02)
        assert w < tw - 40, (big, w)
        parts.append(t)
        t, _ = text(SWITZER, small, 17, x + 24, 140, ink2)
        parts.append(t)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" '
           f'aria-label="2nd in the nation at FBLA Entrepreneurship. 100+ members run on the Org System I built. Eagle Scout, 2025.">'
           f'{"".join(parts)}</svg>')
    (ROOT / "assets/tiles.svg").write_text(svg)


if __name__ == "__main__":
    tiles()
    banner()
    for p in PROJECTS:
        card(*p)
    glyph_table()
    print("built banner, %d cards, glyph table" % len(PROJECTS))
