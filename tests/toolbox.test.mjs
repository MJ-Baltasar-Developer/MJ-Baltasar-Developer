import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderToolbox, renderSignoff, ADVANCE } from '../src/toolbox.mjs';
import { checkSvg } from '../src/svg.mjs';
import { content } from '../src/content.mjs';

const bytes = (s) => new TextEncoder().encode(s).length;
const unesc = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const textEls = (svg) =>
  [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map((m) => ({
    attrs: m[1],
    cls: /class="([^"]+)"/.exec(m[1])?.[1].split(/\s+/) ?? [],
    inner: m[2],
    text: unesc(m[2].replace(/<[^>]+>/g, '')),
  }));
const texts = (svg) => textEls(svg).map((t) => t.text);
const css = (svg) => svg.match(/<style>([\s\S]*?)<\/style>/)[1];
const ruleFor = (svg, cls, prop) =>
  new RegExp(`\\.${cls}\\{[^}]*${prop}:\\s*([^;}]+)`).exec(css(svg))?.[1].trim();
const faces = (svg) => [...svg.matchAll(/font-family:'([^']+)';src/g)].map((m) => m[1]);
const box = (svg) => {
  const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg).map(Number);
  return { w, h };
};
const attr = (tag, n) => Number(new RegExp(`\\b${n}="(-?[\\d.]+)"`).exec(tag)?.[1]);
const strAttr = (tag, n) => new RegExp(`\\b${n}="([^"]*)"`).exec(tag)?.[1];

// Bounding box of a path written with absolute M / H / V / A commands only (what the renderers emit).
function pathBox(d) {
  let x = 0;
  let y = 0;
  const xs = [];
  const ys = [];
  for (const m of d.matchAll(/([MHVAZ])([^MHVAZ]*)/g)) {
    const n = m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (m[1] === 'M') [x, y] = n;
    else if (m[1] === 'H') x = n[0];
    else if (m[1] === 'V') y = n[0];
    else if (m[1] === 'A') [x, y] = [n[5], n[6]];
    else continue;
    xs.push(x);
    ys.push(y);
  }
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

// Every badge: its group's translate, its path (shape, fill, stroke, box) and its label text.
function badges(svg) {
  return [...svg.matchAll(/<g class="badge"[^>]*transform="translate\(([\d.]+) ([\d.]+)\)">\s*(<path\b[^>]*\/>)\s*(<text\b[^>]*>[\s\S]*?<\/text>)\s*<\/g>/g)].map((m) => {
    const p = m[3];
    const d = strAttr(p, 'd');
    const b = pathBox(d);
    const el = textEls(m[4])[0];
    return {
      x: Number(m[1]),
      y: Number(m[2]),
      w: b.x1 - b.x0 + 2 * b.x0, // path is inset by half the stroke on every side
      h: b.y1 - b.y0 + 2 * b.y0,
      d,
      fill: strAttr(p, 'fill'),
      stroke: strAttr(p, 'stroke'),
      text: el.text,
      textAttrs: el.attrs,
      textCls: el.cls,
      pathCls: strAttr(p, 'class'),
    };
  });
}
const labels = (svg) => textEls(svg).filter((e) => e.cls.includes('gl'));

const groups = content.toolbox;
const allItems = groups.flatMap((g) => g.items);
const toolbox = renderToolbox(groups);
const signoff = renderSignoff(content.signoff);
const BADGE_MIN_FONT = 18;
const RIGHT_LIMIT = 580;

// ---- real glyph advances, loaded on first use (a broken venv fails only the measuring tests) ----

const root = fileURLToPath(new URL('..', import.meta.url));
const venvPython = path.join(root, '.venv', 'bin', 'python');
const PY = `
import json, sys
from fontTools.ttLib import TTFont
f = TTFont(sys.argv[1])
hm = f['hmtx']
print(json.dumps({'upem': f['head'].unitsPerEm, 'adv': {str(cp): hm[g][0] for cp, g in f.getBestCmap().items()}}))
`;
const SKIP_WIDTH = existsSync(venvPython) ? false : 'skipped: .venv missing (create it with scripts/subset-fonts.sh)';
let metricsCache = null;
const getMetrics = () =>
  (metricsCache ??= JSON.parse(execFileSync(venvPython, ['-I', '-c', PY, path.join(root, 'assets', 'fonts', 'space-mono.woff2')], { encoding: 'utf8' })));
// Space Mono width of a string at a size (kerning ignored; monospace has none), letter-spacing added.
function widthOf(str, size, spacing = 0) {
  const m = getMetrics();
  let units = 0;
  for (const ch of str) {
    const adv = m.adv[String(ch.codePointAt(0))];
    assert.ok(adv !== undefined, `Space Mono has no glyph for ${JSON.stringify(ch)} (browser would fall back)`);
    units += adv;
  }
  return (units * size) / m.upem + spacing * [...str].length;
}
const sizeOfCls = (svg, cls) => Number(parseFloat(ruleFor(svg, cls, 'font-size')));
const spacingOfCls = (svg, cls) => Number(parseFloat(ruleFor(svg, cls, 'letter-spacing') ?? 0));

// ---- toolbox: content ----

test('every toolbox item and every group label appears as visible text', () => {
  const visible = texts(toolbox);
  for (const g of groups) {
    assert.ok(visible.includes(g.group), `label ${g.group}`);
    for (const item of g.items) assert.ok(visible.includes(item), `item ${item}`);
  }
  assert.equal(badges(toolbox).length, allItems.length);
  assert.equal(labels(toolbox).length, groups.length);
});

test("'Yjs (real-time collaboration)' is one badge, not split", () => {
  const yjs = badges(toolbox).filter((b) => b.text.startsWith('Yjs'));
  assert.equal(yjs.length, 1);
  assert.equal(yjs[0].text, 'Yjs (real-time collaboration)');
  assert.ok(!texts(toolbox).some((t) => t === 'Yjs' || t === 'collaboration)'));
});

test('badges appear in content order, each group under its own label', () => {
  const order = [...toolbox.matchAll(/<text\b[^>]*class="(gl|bt)[^"]*"[^>]*>([\s\S]*?)<\/text>/g)].map((m) => unesc(m[2]));
  assert.deepEqual(order, groups.flatMap((g) => [g.group, ...g.items]));
});

test('special characters are escaped in groups and items', () => {
  const svg = renderToolbox([{ group: 'R&D <lab>', items: ['A & B', '"quoted"', 'x<y>'] }]);
  assert.ok(svg.includes('R&amp;D &lt;lab&gt;'));
  assert.ok(svg.includes('A &amp; B'));
  assert.ok(svg.includes('&quot;quoted&quot;'));
  assert.ok(svg.includes('x&lt;y&gt;'));
  assert.doesNotMatch(svg, /<lab>|<y>/);
  assert.deepEqual(checkSvg(svg), []);
  assert.deepEqual(texts(svg), ['R&D <lab>', 'A & B', '"quoted"', 'x<y>']);
});

// ---- toolbox: layout ----

test('toolbox is 600 wide and its height grows with the number of rows', () => {
  const { w, h } = box(toolbox);
  assert.equal(w, 600);
  assert.ok(h > 200, String(h));
  const few = box(renderToolbox([{ group: 'A', items: ['x'] }])).h;
  const many = box(renderToolbox([{ group: 'A', items: Array.from({ length: 40 }, (_, i) => `Item number ${i}`) }])).h;
  assert.ok(many > few + 100, `${few} vs ${many}`);
});

test('no badge extends past x = 580, none starts left of 20, and all sit inside the card', () => {
  const { w, h } = box(toolbox);
  for (const b of badges(toolbox)) {
    assert.ok(b.x >= 20, `${b.text}: x ${b.x}`);
    assert.ok(b.x + b.w <= RIGHT_LIMIT, `${b.text}: x + width = ${b.x + b.w}`);
    assert.ok(b.x + b.w <= w && b.y + b.h <= h - 10, `${b.text}: inside the viewBox`);
  }
});

test('long rows wrap: many items never push a badge past 580 and rows do not overlap', () => {
  const svg = renderToolbox([{ group: 'Stress', items: Array.from({ length: 60 }, (_, i) => `Tool-${i}`.padEnd(3 + (i % 9) * 2, 'x')) }, { group: 'Long', items: ['Yjs (real-time collaboration)', 'z'.repeat(40)] }]);
  const bs = badges(svg);
  assert.equal(bs.length, 62);
  const ys = new Set(bs.map((b) => b.y));
  assert.ok(ys.size >= 5, `${ys.size} rows`);
  for (const b of bs) assert.ok(b.x + b.w <= RIGHT_LIMIT, `${b.text}: ${b.x + b.w}`);
  for (let i = 0; i < bs.length; i++) {
    for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i];
      const c = bs[j];
      const overlapX = a.x < c.x + c.w && c.x < a.x + a.w;
      const overlapY = a.y < c.y + c.h && c.y < a.y + a.h;
      assert.ok(!(overlapX && overlapY), `${a.text} overlaps ${c.text}`);
    }
  }
  assert.deepEqual(checkSvg(svg), []);
});

// Badges of one group, split into rows by their y, as { text, w } lists.
function rowsByGroup(svg, grps) {
  const bs = badges(svg);
  let k = 0;
  return grps.map((g) => {
    const mine = bs.slice(k, (k += g.items.length));
    const ys = [...new Set(mine.map((b) => b.y))];
    return ys.map((y) => mine.filter((b) => b.y === y));
  });
}
const rowW = (ws) => ws.reduce((a, b) => a + b, 0) + 10 * (ws.length - 1);
// Smallest possible widest row over every in-order split of widths into `rows` rows (brute force).
function bestMax(ws, rows) {
  if (rows === 1) return rowW(ws);
  let best = Infinity;
  for (let i = 1; i <= ws.length - rows + 1; i++) best = Math.min(best, Math.max(rowW(ws.slice(0, i)), bestMax(ws.slice(i), rows - 1)));
  return best;
}

// Five equal badges of 9 chars. Each is ceil(9 * 18 * 0.612 + 2 * 14) = ceil(127.144) = 128 wide, gap 10.
// Four fit a row: 4 * 128 + 3 * 10 = 542 <= 560. Five do not: 5 * 128 + 4 * 10 = 680 > 560.
// So greedy gives 4 + 1, and the even split 3 + 2 (widest row 3 * 128 + 2 * 10 = 404) is better.
const FIVE = { group: 'Five', items: ['aaaaaaaaa', 'bbbbbbbbb', 'ccccccccc', 'ddddddddd', 'eeeeeeeee'] };

test('rows are balanced: the widest row is the narrowest any in-order split into that many rows allows', () => {
  const stress = [
    FIVE,
    { group: 'Mixed', items: ['Rust', 'TypeScript', 'JavaScript', 'Python', 'C++', 'SQL', 'Yjs (real-time collaboration)', 'x'] },
  ];
  for (const [svg, grps] of [[toolbox, groups], [renderToolbox(stress), stress]]) {
    rowsByGroup(svg, grps).forEach((rows, gi) => {
      const flat = rows.flat();
      assert.deepEqual(flat.map((b) => b.text), grps[gi].items, 'order kept');
      const widest = Math.max(...rows.map((r) => rowW(r.map((b) => b.w))));
      assert.ok(widest <= 560, `${grps[gi].group}: ${widest}`);
      assert.equal(widest, bestMax(flat.map((b) => b.w), rows.length), `${grps[gi].group}: rows ${rows.map((r) => r.length).join('+')}`);
    });
  }
});

test('no multi-row group ends on a single badge when a more even split fits', () => {
  // greedy filling gives 4 + 1 for FIVE (see above); an even split fits. 3 + 2 and 2 + 3 are mirror
  // images here (same widest row, same sum of squares), and the DP returns the first one it reaches: 2 + 3.
  const [rows] = rowsByGroup(renderToolbox([FIVE]), [FIVE]);
  assert.deepEqual(rows.map((r) => r.length), [2, 3]);
  assert.ok(rows.at(-1).length >= 2, `last row has ${rows.at(-1).length}: ${rows.map((r) => r.length).join('+')}`);
  // the real toolbox: rows per group are 3+3, 3+2, 4+2, 2 and 4
  const real = rowsByGroup(toolbox, groups).map((rs) => rs.map((r) => r.length));
  assert.deepEqual(real, [[3, 3], [3, 2], [4, 2], [2], [4]]);
  for (const rs of real) if (rs.length >= 2) assert.ok(rs.at(-1) >= 2, rs.join('+'));
});

test('a single badge wider than 560 throws a clear error', () => {
  assert.throws(() => renderToolbox([{ group: 'G', items: ['ok', 'z'.repeat(60)] }]), /"z{60}".*wide.*560/);
  assert.doesNotThrow(() => renderToolbox([{ group: 'G', items: ['z'.repeat(45)] }])); // 45 chars is 524 wide: ceil(45 * 11.016 + 28) = ceil(523.72)
  // Boundary, computed from the same formula: the most chars whose badge is <= 560 wide.
  const width = (n) => Math.ceil(n * 18 * ADVANCE + 2 * 14);
  let fits = 0;
  while (width(fits + 1) <= 560) fits++;
  assert.equal(fits, 48); // width(48) = ceil(556.77) = 557; width(49) = ceil(567.78) = 568
  const [ok] = badges(renderToolbox([{ group: 'G', items: ['z'.repeat(fits)] }]));
  assert.equal(ok.w, 557);
  assert.doesNotThrow(() => renderToolbox([{ group: 'G', items: ['z'.repeat(fits)] }]));
  assert.throws(() => renderToolbox([{ group: 'G', items: ['z'.repeat(fits + 1)] }]), /wide.*560/);
});

test("the monospace advance the layout assumes is pinned at 0.612 em (the measured test checks it against the font)", () => {
  assert.equal(ADVANCE, 0.612);
  // 10 chars at 18 px: ceil(10 * 18 * 0.612 + 2 * 14) = 139
  const [b] = badges(renderToolbox([{ group: 'G', items: ['abcdefghij'] }]));
  assert.equal(b.w, 139);
});

test('the real toolbox: badges in a row share a top, rows are in order, and no two badges overlap', () => {
  const bs = badges(toolbox);
  for (let i = 0; i < bs.length; i++) {
    if (i) assert.ok(bs[i].y >= bs[i - 1].y, `${bs[i].text} is above the previous badge`);
    for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i];
      const c = bs[j];
      assert.ok(!(a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h), `${a.text} overlaps ${c.text}`);
    }
  }
  // group labels sit above their first badge, in order
  const ls = labels(toolbox).map((e) => attr(e.attrs, 'y'));
  assert.deepEqual([...ls].sort((a, b) => a - b), ls);
});

// ---- toolbox: look ----

test('badges are Space Mono, cream, at least 18, in the plan\'s colour cycle with rounded 6/18 corners', () => {
  assert.equal(ruleFor(toolbox, 'bt', 'font-family'), "'Space Mono'");
  assert.equal(ruleFor(toolbox, 'bt', 'fill'), '#f3e7cf');
  assert.ok(sizeOfCls(toolbox, 'bt') >= BADGE_MIN_FONT, `badge font ${sizeOfCls(toolbox, 'bt')}`);
  const bs = badges(toolbox);
  const cycle = bs.slice(0, 6).map((b) => b.fill);
  assert.deepEqual(cycle, ['#1f7a8c', '#b8412c', '#0f1b2d', '#1f7a8c', '#b8412c', '#0f1b2d']);
  for (const [i, b] of bs.entries()) {
    assert.equal(b.fill, ['#1f7a8c', '#b8412c', '#0f1b2d'][i % 3], `${b.text}: colour cycles across groups`);
    if (b.fill === '#0f1b2d') assert.equal(b.stroke, '#9fd3e0', `${b.text}: navy badge has a sky border`);
    // clockwise from the top-left, like CSS border-radius: 6px 18px 6px 18px (circular arcs)
    const arcs = [...b.d.matchAll(/A(\d+) (\d+) 0 0 1/g)];
    assert.deepEqual(arcs.map((a) => Number(a[1])), [6, 18, 6, 18], `${b.text}: corners`);
    for (const a of arcs) assert.equal(a[1], a[2], `${b.text}: circular arcs`);
    assert.ok(b.h >= 30, `${b.text}: height ${b.h}`);
  }
  for (const el of textEls(toolbox)) {
    if (el.cls.includes('bt')) assert.match(el.attrs, /text-anchor="middle"/);
  }
});

test('group labels are Space Mono mustard at least 18; the card is navy with the pitch card\'s teal rounded outline', () => {
  assert.equal(ruleFor(toolbox, 'gl', 'font-family'), "'Space Mono'");
  assert.equal(ruleFor(toolbox, 'gl', 'fill'), '#e0b23c');
  assert.ok(sizeOfCls(toolbox, 'gl') >= 18);
  const card = /<rect\b[^>]*class="card"[^>]*>/.exec(toolbox);
  assert.ok(card, 'card rect');
  assert.equal(strAttr(card[0], 'fill'), '#0f1b2d');
  assert.equal(strAttr(card[0], 'stroke'), '#1f7a8c');
  assert.equal(strAttr(card[0], 'rx'), '22');
  const { w, h } = box(toolbox);
  assert.ok(attr(card[0], 'x') >= 0 && attr(card[0], 'y') >= 0);
  assert.ok(attr(card[0], 'x') + attr(card[0], 'width') <= w && attr(card[0], 'y') + attr(card[0], 'height') <= h);
});

test('the toolbox embeds only Space Mono, has no animation to hide anything, and no glyph symbols in text', () => {
  assert.deepEqual(faces(toolbox), ['Space Mono']);
  for (const t of texts(toolbox)) assert.doesNotMatch(t, /[▶►▸●◆✉★]/, t);
  assert.doesNotMatch(toolbox, /<animate|<set\b|<script|<foreignObject|<a\b|href=/);
});

// ---- toolbox: measured against the real font ----

test('measured: each badge text fits inside its badge with padding, and each label ends inside x = 580', { skip: SKIP_WIDTH }, () => {
  const size = sizeOfCls(toolbox, 'bt');
  const bs = badges(toolbox);
  assert.equal(bs.length, allItems.length);
  for (const b of bs) {
    const tw = widthOf(b.text, size, spacingOfCls(toolbox, 'bt'));
    assert.ok(tw + 2 * 10 <= b.w, `${b.text}: text ${tw.toFixed(1)} + 20 padding > badge ${b.w}`);
    assert.ok(b.w - tw <= 2 * 22, `${b.text}: badge ${b.w} is much wider than its text ${tw.toFixed(1)}`);
  }
  const ls = labels(toolbox);
  assert.equal(ls.length, groups.length);
  for (const el of ls) {
    const x = attr(el.attrs, 'x');
    const end = x + widthOf(el.text, sizeOfCls(toolbox, 'gl'), spacingOfCls(toolbox, 'gl'));
    assert.ok(end <= RIGHT_LIMIT, `${el.text} ends at ${end.toFixed(1)}`);
  }
});

test('measured: the widest real badge (Yjs) fits inside 560 units on its own row', { skip: SKIP_WIDTH }, () => {
  const yjs = badges(toolbox).find((b) => b.text.startsWith('Yjs'));
  const tw = widthOf(yjs.text, sizeOfCls(toolbox, 'bt'));
  assert.ok(tw + 20 <= yjs.w && yjs.w <= 560, `${yjs.w}`);
  const row = badges(toolbox).filter((b) => b.y === yjs.y);
  assert.ok(row.length >= 1);
  for (const b of row) assert.ok(b.x + b.w <= RIGHT_LIMIT);
});

// ---- sign-off ----

const dias = () => [...signoff.matchAll(/<path\b[^>]*class="dia"[^>]*>/g)].map((m) => m[0]);

test('sign-off is 600 x 60 and its one text is exactly the line without diamonds', () => {
  assert.match(signoff, /viewBox="0 0 600 60"/);
  assert.deepEqual(texts(signoff), ['STAY TUNED · MORE BROADCASTS COMING']);
  assert.ok(!signoff.includes('◆'));
  for (const t of texts(signoff)) assert.ok(!t.includes('◆'));
  assert.equal(renderSignoff('◆ A & B ◆').includes('◆'), false);
  assert.deepEqual(texts(renderSignoff('◆ A & B ◆')), ['A & B']);
  assert.ok(renderSignoff('◆ A & B ◆').includes('A &amp; B'));
});

test('sign-off strips every diamond, including inner ones, and survives a diamonds-only line', () => {
  assert.deepEqual(texts(renderSignoff('A ◆ B ◆ C')), ['A B C']);
  const only = renderSignoff('◆ ◆◆ ◆');
  assert.equal(only.includes('◆'), false);
  assert.deepEqual(texts(only).map((t) => t.trim()), ['']);
});

test('sign-off has exactly two diamond shapes, one each side of the text', () => {
  const ds = dias();
  assert.equal(ds.length, 2);
  // each diamond is a 4-point closed shape, centred by its group's translate
  const centres = [...signoff.matchAll(/<g transform="translate\(([\d.]+) ([\d.]+)\)"><g class="pulse"[^>]*><path\b[^>]*class="dia"[^>]*d="([^"]+)"/g)];
  assert.equal(centres.length, 2);
  for (const c of centres) {
    assert.equal(c[3].match(/[ML]/g).length, 4, 'four vertices');
    assert.match(c[3], /Z$/);
    assert.equal(Number(c[2]), 30, 'vertically centred in 60');
  }
  const [left, right] = centres.map((c) => Number(c[1]));
  assert.ok(left < 300 && right > 300 && Math.abs(left + right - 600) < 0.01, `${left} / ${right}`);
  for (const d of ds) assert.equal(strAttr(d, 'fill'), '#e0b23c');
});

test('sign-off text is mustard Space Mono at least 18, centred; only Space Mono is embedded', () => {
  assert.equal(ruleFor(signoff, 'so', 'font-family'), "'Space Mono'");
  assert.equal(ruleFor(signoff, 'so', 'fill'), '#e0b23c');
  assert.ok(sizeOfCls(signoff, 'so') >= 18);
  const el = textEls(signoff)[0];
  assert.match(el.attrs, /text-anchor="middle"/);
  assert.deepEqual(faces(signoff), ['Space Mono']);
  assert.match(signoff, /<(?:rect|path)\b[^>]*class="card"[^>]*fill="#0f1b2d"/);
});

test('measured: the sign-off text sits between the diamonds with room to spare, inside 600', { skip: SKIP_WIDTH }, () => {
  const el = textEls(signoff)[0];
  const spacing = spacingOfCls(signoff, 'so');
  const w = widthOf(el.text, sizeOfCls(signoff, 'so'), spacing);
  const cx = attr(el.attrs, 'x');
  const left = cx - w / 2;
  const right = cx + w / 2;
  const centres = [...signoff.matchAll(/<g transform="translate\(([\d.]+) 30\)"><g class="pulse"/g)].map((m) => Number(m[1]));
  const half = Math.max(...[...signoff.matchAll(/class="dia"[^>]*d="([^"]+)"/g)].map((m) => pathBox(m[1].replace(/L/g, 'M')).x1 - 0));
  assert.ok(half > 0);
  assert.ok(left - (centres[0] + half) >= 12, `left gap ${(left - (centres[0] + half)).toFixed(1)}`);
  assert.ok(centres[1] - half - right >= 12, `right gap ${(centres[1] - half - right).toFixed(1)}`);
  assert.ok(left >= 20 && right <= 580, `${left.toFixed(1)}..${right.toFixed(1)}`);
});

test('diamonds pulse with CSS keyframes that never touch opacity 0 or scale 0', () => {
  const kf = /@keyframes\s+pulse\s*\{([\s\S]*?\})\s*\}/.exec(signoff);
  assert.ok(kf, 'pulse keyframes');
  const rules = [...kf[1].matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  assert.ok(rules.length >= 2);
  for (const [, sel, decls] of rules) {
    assert.doesNotMatch(decls, /opacity\s*:\s*0(?![\d.])/, `${sel} sets opacity 0`);
    assert.doesNotMatch(decls, /scale\(\s*0\s*\)/, `${sel} scales to 0`);
    const o = /opacity\s*:\s*([\d.]+)/.exec(decls);
    if (o) assert.ok(Number(o[1]) >= 0.4, `${sel}: opacity ${o[1]} would hide the diamond`);
  }
  const first = rules.find(([, sel]) => /(^|,)\s*(0%|from)\s*(,|$)/.test(sel));
  assert.ok(first, 'has a first frame');
  assert.doesNotMatch(first[2], /opacity\s*:\s*0(?![\d.])/);
  assert.match(signoff, /\.pulse\{[^}]*animation:\s*pulse\b/);
  assert.equal([...signoff.matchAll(/class="pulse"/g)].length, 2);
  // animation touches the diamonds only, never the text
  assert.doesNotMatch(signoff, /<text\b[^>]*class="[^"]*pulse/);
  assert.doesNotMatch(ruleFor(signoff, 'so', 'animation') ?? '', /./);
});

// ---- all ----

test('toolbox and sign-off pass checkSvg, are under 150000 bytes, use no SMIL or script and keep role="img"', () => {
  for (const [key, svg] of Object.entries({ toolbox, signoff })) {
    assert.deepEqual(checkSvg(svg), [], key);
    assert.ok(bytes(svg) < 150000, `${key}: ${bytes(svg)}`);
    assert.doesNotMatch(svg, /<animate|<set\b|<script|<foreignObject/, key);
    assert.match(svg, /role="img"/, key);
    assert.match(svg, /<title>[^<]+<\/title>/, key);
    assert.match(svg, /prefers-reduced-motion: reduce/, key);
  }
});

test('the toolbox <desc> lists every item for screen readers', () => {
  const desc = /<desc>([\s\S]*?)<\/desc>/.exec(toolbox)[1];
  for (const g of groups) {
    assert.ok(unesc(desc).includes(g.group));
    for (const item of g.items) assert.ok(unesc(desc).includes(item), item);
  }
});
