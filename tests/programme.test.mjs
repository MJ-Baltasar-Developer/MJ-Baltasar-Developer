import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderProgrammeTitle, renderSlot, renderPlayStrip } from '../src/programme.mjs';
import { checkSvg, wrapText } from '../src/svg.mjs';
import { content } from '../src/content.mjs';

const bytes = (s) => new TextEncoder().encode(s).length;
const unesc = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// Visible text of every <text> element (tspans flattened), unescaped, with its attributes.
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
// CSS cascade for an element's classes: of the matching rules, the one written last wins.
const cascade = (svg, classes, prop) => {
  let best;
  for (const c of classes) {
    const re = new RegExp(`\\.${c}\\{[^}]*${prop}:\\s*([^;}]+)`, 'g');
    for (const m of css(svg).matchAll(re)) if (!best || m.index > best.at) best = { at: m.index, v: m[1].trim() };
  }
  return best?.v;
};
const sizeOf = (svg, el) => {
  const inline = /font-size\s*[:=]\s*"?([\d.]+)/.exec(el.attrs);
  if (inline) return Number(inline[1]);
  const s = cascade(svg, el.cls, 'font-size');
  return s ? Number(parseFloat(s)) : undefined;
};
const isChip = (el) => el.cls.includes('chip');
const faces = (svg) => [...svg.matchAll(/font-family:'([^']+)';src/g)].map((m) => m[1]);
// Families the slot really uses: font-family declared by non-@font-face rules whose class is on an element.
const usedFamilies = (svg) => {
  const rules = css(svg).replace(/@font-face\{[^}]*\}/g, '').replace(/@media[^{]*\{[\s\S]*?\}\s*\}/g, '');
  const onElements = new Set([...svg.slice(svg.indexOf('</style>')).matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
  const used = new Set();
  for (const [, sel, decls] of rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const classes = [...sel.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
    const fam = /font-family:\s*'([^']+)'/.exec(decls)?.[1];
    if (fam && classes.some((c) => onElements.has(c))) used.add(fam);
  }
  return [...used].sort();
};
const box = (svg) => {
  const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg).map(Number);
  return { w, h };
};
const attr = (tag, n) => Number(new RegExp(`\\b${n}="(-?[\\d.]+)"`).exec(tag)?.[1]);

const CHIP_CHARS = 48;
const BODY_CHARS = 46;
const TEXT_LIMIT = 582; // x + width of any line must stay inside this (600 wide, 18 margin)

const title = renderProgrammeTitle();
const slots = Object.fromEntries(content.slots.map((s) => [s.slug, renderSlot(s)]));
const mossSlot = content.slots.find((s) => s.slug === 'moss-run');
const strip = renderPlayStrip(mossSlot);
const all = { title, ...slots, strip };
const moss = slots['moss-run'];

// ---- real glyph advances, read once per font with fontTools (same call style as fonts.test.mjs) ----

const root = fileURLToPath(new URL('..', import.meta.url));
const venvPython = path.join(root, '.venv', 'bin', 'python');
const FONT_FILES = {
  'Bungee': 'bungee.woff2',
  'Righteous': 'righteous.woff2',
  'Space Mono': 'space-mono.woff2',
  'Space Mono Bold': 'space-mono-bold.woff2',
  'Josefin Sans': 'josefin-sans.woff2',
  'Josefin Sans Bold': 'josefin-sans-bold.woff2',
};
const PY = `
import json, sys
from fontTools.ttLib import TTFont
out = {}
for fam, p in json.loads(sys.argv[1]).items():
    f = TTFont(p)
    hm = f['hmtx']
    out[fam] = {'upem': f['head'].unitsPerEm, 'adv': {str(cp): hm[g][0] for cp, g in f.getBestCmap().items()}}
print(json.dumps(out))
`;
const HAVE_VENV = existsSync(venvPython);
// Loaded on first use, inside the tests that measure, so a broken venv fails only those tests.
let metricsCache = null;
function getMetrics() {
  metricsCache ??= JSON.parse(
    execFileSync(
      venvPython,
      ['-I', '-c', PY, JSON.stringify(Object.fromEntries(Object.entries(FONT_FILES).map(([k, f]) => [k, path.join(root, 'assets', 'fonts', f)])))],
      { encoding: 'utf8' },
    ),
  );
  return metricsCache;
}
const SKIP_WIDTH = HAVE_VENV ? false : 'skipped: .venv missing (create it with scripts/subset-fonts.sh)';

// Width of a string in one family at one size (kerning ignored, letter-spacing added).
function widthOf(str, family, size, spacing = 0) {
  const m = getMetrics()[family];
  let units = 0;
  for (const ch of str) {
    const adv = m.adv[String(ch.codePointAt(0))];
    assert.ok(adv !== undefined, `${family} has no glyph for ${JSON.stringify(ch)} (browser would fall back)`);
    units += adv;
  }
  return (units * size) / m.upem + spacing * [...str].length;
}
// Rendered width of a <text> element: the bold label tspan in the .lb family, the rest in the element's own.
function lineWidth(svg, el) {
  const size = sizeOf(svg, el);
  const own = cascade(svg, el.cls, 'font-family')?.replace(/'/g, '');
  const spacing = Number(parseFloat(cascade(svg, el.cls, 'letter-spacing') ?? 0));
  let w = 0;
  for (const part of el.inner.split(/(<tspan\b[\s\S]*?<\/tspan>)/)) {
    if (!part) continue;
    const bold = /^<tspan\b[^>]*class="lb"/.test(part);
    const family = bold ? ruleFor(svg, 'lb', 'font-family').replace(/'/g, '') : own;
    w += widthOf(unesc(part.replace(/<[^>]+>/g, '')), family, size, spacing);
  }
  return w;
}
const xOf = (el) => Number(/\bx="([\d.]+)"/.exec(el.attrs)[1]);

// ---- every slot ----

test('every slot contains its name, every word of desc and every chip', () => {
  for (const s of content.slots) {
    const visible = texts(slots[s.slug]).join(' ');
    assert.ok(visible.includes(s.name), `${s.slug}: name`);
    for (const word of s.desc.split(/\s+/)) assert.ok(visible.includes(word), `${s.slug}: missing word ${word}`);
    for (const chip of s.chips) assert.ok(visible.includes(chip), `${s.slug}: missing chip ${chip}`);
  }
});

test('every slot contains its time and every word of every extras text', () => {
  for (const s of content.slots) {
    const visible = texts(slots[s.slug]).join(' ');
    assert.ok(texts(slots[s.slug]).includes(s.time), `${s.slug}: time`);
    for (const x of s.extras) for (const word of x.text.split(/\s+/)) assert.ok(visible.includes(word), `${s.slug}: missing extras word ${word}`);
  }
});

// "Label:" followed by a space, or by the end of the line (a long first word can leave the label alone).
const startsWithLabel = (line, label) => line === `${label}:` || line.startsWith(`${label}: `);

test('each extras label appears bold with a colon, then its text', () => {
  for (const s of content.slots) {
    const svg = slots[s.slug];
    for (const x of s.extras) {
      assert.ok(texts(svg).some((t) => startsWithLabel(t, x.label)), `${s.slug}: "${x.label}:" then a space or the line end`);
      assert.ok(svg.includes(`>${x.label}: </tspan>`) || svg.includes(`>${x.label}:</tspan>`), `${s.slug}: bold tspan for ${x.label}`);
    }
    assert.match(svg, /<tspan\b[^>]*class="lb"/);
    assert.equal(ruleFor(svg, 'lb', 'font-family'), "'Josefin Sans Bold'");
  }
});

test('all non-chip <text> font sizes are >= 18; desc is 20, extras 18 at 80% opacity; the name is >= 24', () => {
  for (const [key, svg] of Object.entries(slots)) {
    const els = textEls(svg);
    assert.ok(els.length > 0, key);
    for (const el of els) {
      const size = sizeOf(svg, el);
      assert.ok(size !== undefined, `${key}: no size for ${el.attrs}`);
      if (!isChip(el)) assert.ok(size >= 18, `${key}: ${el.text} is ${size}`);
      if (el.cls.includes('body') && !el.cls.includes('ex')) assert.equal(size, 20, `${key}: desc`);
      if (el.cls.includes('ex')) assert.equal(size, 18, `${key}: extras`);
      if (el.cls.includes('nm')) assert.ok(size >= 24, `${key}: name ${size}`);
    }
    if (textEls(svg).some((e) => e.cls.includes('ex'))) assert.equal(ruleFor(svg, 'ex', 'opacity'), '.8', `${key}: extras opacity`);
    // no font-size anywhere in the CSS below 14
    for (const m of css(svg).matchAll(/font-size:\s*([\d.]+)px/g)) assert.ok(Number(m[1]) >= 14, `${key}: css ${m[1]}`);
  }
});

test('chips are Space Mono, dark teal and at least 14; they are the only text below 18', () => {
  for (const [key, svg] of Object.entries(slots)) {
    const chips = textEls(svg).filter(isChip);
    assert.ok(chips.length >= 1, key);
    assert.equal(ruleFor(svg, 'chip', 'font-family'), "'Space Mono'");
    assert.equal(ruleFor(svg, 'chip', 'fill'), '#17606e');
    for (const el of chips) assert.ok(sizeOf(svg, el) >= 14, `${key}: chip ${sizeOf(svg, el)}`);
    for (const el of textEls(svg).filter((e) => !isChip(e))) assert.ok(sizeOf(svg, el) >= 18);
  }
});

test(`no desc/extras line is longer than ${BODY_CHARS} characters (label included)`, () => {
  for (const [key, svg] of Object.entries(slots)) {
    for (const el of textEls(svg).filter((e) => e.cls.includes('body'))) {
      assert.ok(el.text.length <= BODY_CHARS, `${key}: ${el.text.length}: ${el.text}`);
    }
  }
});

test(`desc wraps exactly like wrapText(desc, ${BODY_CHARS})`, () => {
  for (const s of content.slots) {
    const lines = textEls(slots[s.slug]).filter((e) => e.cls.includes('body') && !e.cls.includes('ex')).map((e) => e.text);
    assert.deepEqual(lines, wrapText(s.desc, BODY_CHARS), s.slug);
  }
});

const bodyLines = (svg) => textEls(svg).filter((e) => e.cls.includes('body') && !e.cls.includes('ex')).map((e) => e.text);
const exLines = (svg) => textEls(svg).filter((e) => e.cls.includes('ex')).map((e) => e.text);
const chipLines = (svg) => textEls(svg).filter(isChip).map((e) => e.text);

test('desc lines joined with a space rebuild desc exactly', () => {
  for (const s of content.slots) assert.equal(bodyLines(slots[s.slug]).join(' '), s.desc, s.slug);
});

test('extras lines joined with a space rebuild "label: text" for every extras entry', () => {
  for (const s of content.slots) {
    const lines = exLines(slots[s.slug]);
    const paragraphs = [];
    for (const l of lines) {
      if (paragraphs.length < s.extras.length && startsWithLabel(l, s.extras[paragraphs.length].label)) paragraphs.push([l]);
      else paragraphs.at(-1).push(l);
    }
    assert.equal(paragraphs.length, s.extras.length, s.slug);
    s.extras.forEach((x, i) => assert.equal(paragraphs[i].join(' '), `${x.label}: ${x.text}`, `${s.slug}: ${x.label}`));
  }
});

test('chip lines joined with a space rebuild chips joined with " · "; none is longer than CHIP_CHARS (48)', () => {
  for (const s of content.slots) {
    const lines = chipLines(slots[s.slug]);
    assert.equal(lines.join(' '), s.chips.join(' · '), s.slug);
    for (const l of lines) assert.ok(l.length <= CHIP_CHARS, `${s.slug}: ${l.length}: ${l}`);
  }
});

test('no desc, extras or chip line starts with the "·" separator, and the edge cases wrap as designed', () => {
  const base = content.slots[0];
  // Fits: "Why: " + 38 chars + " ·" = 45 <= 46, so line 1 really is "Why: <word> ·".
  const word38 = 'y'.repeat(38);
  const fits = renderSlot({ ...base, extras: [{ label: 'Why', text: `${word38} · tail words after the separator` }] });
  const fitsLines = exLines(fits);
  assert.equal(fitsLines[0], `Why: ${word38} ·`);
  assert.ok(fitsLines.length >= 2);
  assert.equal(fitsLines.join(' '), `Why: ${word38} · tail words after the separator`);
  // Plain wrapping would start line 2 with "·" ("Why: " + 40 chars = 45, and " ·" needs 47); gluing moves the word.
  const word40 = 'y'.repeat(40);
  const pushed = renderSlot({ ...base, extras: [{ label: 'Why', text: `${word40} · tail words after the separator` }] });
  const pushedLines = exLines(pushed);
  assert.equal(pushedLines[0], 'Why:');
  assert.equal(pushedLines[1], `${word40} ·`);
  assert.equal(pushedLines.join(' '), `Why: ${word40} · tail words after the separator`);
  // Chips: "A*22 · B*22" is 47 chars, so a plain wrap would start line 2 with "·"; glued, "B" moves down.
  const chipSvg = renderSlot({ ...base, chips: ['A'.repeat(22), 'B'.repeat(22), 'C'] });
  const cl = chipLines(chipSvg);
  assert.deepEqual(cl, [`${'A'.repeat(22)} ·`, `${'B'.repeat(22)} · C`]);
  assert.equal(cl.join(' '), ['A'.repeat(22), 'B'.repeat(22), 'C'].join(' · '));
  // Desc goes through the same gluing. "w*10 d*34" is 45 chars and " ·" would make 47 > 46, so plain
  // wrapping would start line 2 with "·"; glued, the last word moves down with it.
  const descText = `${'w'.repeat(10)} ${'d'.repeat(34)} · tail`;
  const descSvg = renderSlot({ ...base, desc: descText });
  assert.deepEqual(bodyLines(descSvg), ['w'.repeat(10), `${'d'.repeat(34)} · tail`]);
  assert.equal(bodyLines(descSvg).join(' '), descText);

  for (const svg of [...Object.values(slots), fits, pushed, chipSvg, descSvg]) {
    for (const l of [...bodyLines(svg), ...exLines(svg), ...chipLines(svg)]) assert.doesNotMatch(l, /^\s*·/, l);
  }
  for (const svg of [fits, pushed, descSvg]) {
    for (const l of [...bodyLines(svg), ...exLines(svg)]) assert.ok(l.length <= BODY_CHARS, `${l.length}: ${l}`);
  }
  for (const l of chipLines(chipSvg)) assert.ok(l.length <= CHIP_CHARS, `${l.length}: ${l}`);
  // the DAGUI extras really do contain " · " that can land at a wrap point
  assert.ok(exLines(slots.dagui).join(' ').includes(' · '));
});

// Every name, desc line, extras line and chip line of every slot (currently 47).
const MEASURED_MIN = content.slots.reduce(
  (n, s) => n + 1 + bodyLines(slots[s.slug]).length + exLines(slots[s.slug]).length + chipLines(slots[s.slug]).length,
  0,
);
test(
  'measured: every desc, extras and chip line, and the name, ends inside x = 582 at its real font and size',
  { skip: SKIP_WIDTH },
  () => {
    let measured = 0;
    for (const [key, svg] of Object.entries(slots)) {
      for (const el of textEls(svg).filter((e) => e.cls.includes('body') || isChip(e) || e.cls.includes('nm'))) {
        const end = xOf(el) + lineWidth(svg, el);
        assert.ok(end <= TEXT_LIMIT, `${key}: "${el.text}" ends at ${end.toFixed(1)}`);
        measured++;
      }
      const tm = textEls(svg).find((e) => e.cls.includes('tm'));
      assert.ok(lineWidth(svg, tm) <= 84 - 8, `${key}: time wider than its box`);
    }
    assert.equal(measured, MEASURED_MIN, `measured ${measured} lines, expected ${MEASURED_MIN}`);
  },
);

test('measured widths are real: a long bold label plus text is wider than the same text without bold', { skip: SKIP_WIDTH }, () => {
  assert.ok(widthOf('Under the hood: ', 'Josefin Sans Bold', 18) > widthOf('Under the hood: ', 'Josefin Sans', 18));
  assert.ok(widthOf('MMMM', 'Josefin Sans', 20) > widthOf('iiii', 'Josefin Sans', 20));
  assert.ok(widthOf('a'.repeat(48), 'Space Mono', 15) <= 48 * 9.2);
  assert.ok(widthOf('a'.repeat(48), 'Space Mono', 15) >= 48 * 9);
});

test('slots are 600 wide and their height grows with content', () => {
  const h = (svg) => box(svg).h;
  for (const [key, svg] of Object.entries(slots)) assert.match(svg, /viewBox="0 0 600 \d+"/, key);
  const base = content.slots[3];
  const more = { ...base, extras: [...base.extras, { label: 'Also', text: 'one more line of text that needs room to wrap onto several lines here.' }] };
  assert.ok(h(renderSlot(more)) > h(renderSlot(base)));
  assert.ok(h(slots.dagui) > h(slots['kaioken-ag']));
});

test('every slot has a halftone dot pattern, a cream paper and a dashed top rule', () => {
  for (const [key, svg] of Object.entries(slots)) {
    assert.match(svg, /<pattern id="dots"/, key);
    assert.match(svg, /<(?:rect|path)\b[^>]*class="paper"[^>]*fill="#f3e7cf"/, key);
    assert.match(svg, /<line\b[^>]*class="rule"[^>]*stroke-dasharray="[\d ,.]+"/, key);
    assert.match(svg, /<(?:rect|path)\b[^>]*fill="url\(#dots\)"/, key);
  }
});

// ---- rounded ends ----

const arcs = (svg) => [...svg.matchAll(/<path class="paper" d="([^"]+)"/g)].map((m) => [...m[1].matchAll(/A(\d+) \d+ 0 0 1 [\d.]+ [\d.]+/g)].map((a) => ({ r: Number(a[1]), at: a.index, d: m[1] })))[0];

test('the title paper has rounded top corners only (rx 10)', () => {
  const a = arcs(title);
  assert.equal(a.length, 2);
  for (const x of a) assert.equal(x.r, 10);
  assert.match(a[0].d, /^M0 10A10 10 0 0 1 10 0H590A10 10 0 0 1 600 10V70H0Z$/);
});

test('a slot has square corners unless { last: true }, which rounds the bottom ones only', () => {
  const s = content.slots[3];
  assert.deepEqual(arcs(renderSlot(s)), []);
  assert.deepEqual(arcs(renderSlot(s, {})), []);
  assert.deepEqual(arcs(renderSlot(s, { last: false })), []);
  const last = arcs(renderSlot(s, { last: true }));
  assert.equal(last.length, 2);
  const { h } = box(renderSlot(s, { last: true }));
  assert.match(last[0].d, new RegExp(`^M0 0H600V${h - 10}A10 10 0 0 1 590 ${h}H10A10 10 0 0 1 0 ${h - 10}Z$`));
  assert.ok(renderSlot(s, { last: true }).includes('class="rule"'));
});

test('c.slots.map(renderSlot) still works: the index argument is not options, bottoms stay square', () => {
  const mapped = content.slots.map(renderSlot);
  assert.equal(mapped.length, 4);
  mapped.forEach((svg, i) => {
    assert.deepEqual(arcs(svg), [], `index ${i}`);
    assert.equal(svg, renderSlot(content.slots[i]), `index ${i}`);
  });
  for (const bad of [null, 0, 1, 3, 'last', true, undefined]) {
    assert.deepEqual(arcs(renderSlot(content.slots[0], bad)), [], String(bad));
  }
  assert.equal(arcs(content.slots.map((s, i, a) => renderSlot(s, { last: i === a.length - 1 }))[3]).length, 2);
});

test('every slot uses the same time-box x and width; the box is navy and the time mustard Space Mono', () => {
  const geo = Object.entries(slots).map(([key, svg]) => {
    const m = /<rect\b[^>]*class="time"[^>]*>/.exec(svg);
    assert.ok(m, `${key}: time rect`);
    assert.match(m[0], /fill="#0f1b2d"/);
    assert.equal(ruleFor(svg, 'tm', 'fill'), '#e0b23c');
    assert.match(ruleFor(svg, 'tm', 'font-family'), /^'Space Mono( Bold)?'$/);
    const { w, h } = box(svg);
    assert.ok(attr(m[0], 'x') >= 0 && attr(m[0], 'x') + attr(m[0], 'width') <= w, `${key}: box x`);
    assert.ok(attr(m[0], 'y') + attr(m[0], 'height') <= h, `${key}: box y`);
    return `${attr(m[0], 'x')}/${attr(m[0], 'width')}`;
  });
  assert.equal(new Set(geo).size, 1, geo.join(' '));
});

test('every slot uses the same left text margin', () => {
  const xs = Object.entries(slots).map(([, svg]) => new Set(textEls(svg).filter((e) => e.cls.includes('body')).map((e) => /\bx="([\d.]+)"/.exec(e.attrs)[1])));
  for (const s of xs) assert.equal(s.size, 1);
  assert.equal(new Set(xs.map((s) => [...s][0])).size, 1);
});

test('each slot embeds exactly the fonts its elements use, and a slot without extras skips Josefin Sans Bold', () => {
  const noExtras = renderSlot({ ...content.slots[3], extras: [] });
  for (const [key, svg] of Object.entries({ ...slots, noExtras })) {
    assert.ok(usedFamilies(svg).length >= 4, key);
    assert.deepEqual(faces(svg).sort(), usedFamilies(svg), key);
  }
  assert.ok(!faces(noExtras).includes('Josefin Sans Bold'));
  assert.ok(!noExtras.includes('class="lb"'));
  assert.ok(faces(slots.dagui).includes('Josefin Sans Bold'));
  assert.deepEqual(faces(title).sort(), ['Bungee']);
  assert.deepEqual(faces(strip), ['Josefin Sans Bold']);
  assert.deepEqual(usedFamilies(strip), ['Josefin Sans Bold']);
});

// ---- Moss-Run ----

test('Moss-Run keeps its curly quotes and has no PLAY IT NOW; no slot has a play line or triangle', () => {
  assert.ok(texts(moss).join(' ').includes('“Moss-Run”'));
  for (const [key, svg] of Object.entries(slots)) {
    assert.ok(!svg.includes('PLAY IT NOW'), key);
    assert.doesNotMatch(svg, /class="tri"|<polygon/, key);
  }
  assert.ok(!renderSlot(mossSlot).includes('PLAY IT NOW'));
});

test('no slot is a link and none has a glyph symbol in text', () => {
  for (const [key, svg] of Object.entries(all)) {
    assert.doesNotMatch(svg, /<a\b|href=/, key);
    for (const t of texts(svg)) assert.doesNotMatch(t, /[▶►▸●◆✉★]/, key);
  }
});

// ---- play strip ----

test('the play strip is 600 x 44 cream paper with halftone, no dashed rule, and a red drawn triangle', () => {
  assert.match(strip, /viewBox="0 0 600 44"/);
  assert.match(strip, /<(?:rect|path)\b[^>]*class="paper"[^>]*fill="#f3e7cf"/);
  assert.match(strip, /<pattern id="dots"/);
  assert.match(strip, /fill="url\(#dots\)"/);
  assert.doesNotMatch(strip, /<line\b|stroke-dasharray/);
  assert.deepEqual(arcs(strip), []);
  assert.match(strip, /<polygon\b[^>]*class="tri"[^>]*fill="#b8412c"/);
  assert.deepEqual(texts(strip), ['PLAY IT NOW']);
  for (const t of texts(strip)) assert.doesNotMatch(t, /[▶►▸●◆✉]/, t);
  assert.ok(!strip.includes('▶'));
  const play = textEls(strip)[0];
  assert.equal(ruleFor(strip, 'play', 'fill'), '#b8412c');
  assert.ok(sizeOf(strip, play) >= 18);
  assert.equal(xOf(play), 116 + 26);
  assert.equal(/points="(\d+),/.exec(strip)[1], '116');
});

test('the play strip is titled for the game, passes checkSvg, is small, and needs a play URL', () => {
  assert.match(strip, /<title>Play Moss-Run in your browser<\/title>/);
  assert.deepEqual(checkSvg(strip), []);
  assert.ok(bytes(strip) < 150000, String(bytes(strip)));
  assert.throws(() => renderPlayStrip(content.slots[0]), /play/i);
  assert.throws(() => renderPlayStrip({ ...mossSlot, play: '' }));
  assert.throws(() => renderPlayStrip(undefined));
});

test('measured: the play strip text and the title end inside their space', { skip: SKIP_WIDTH }, () => {
  const play = textEls(strip)[0];
  const end = xOf(play) + lineWidth(strip, play);
  assert.ok(end <= TEXT_LIMIT, `play text ends at ${end.toFixed(1)}`);
});

// ---- title ----

test('title is 600 x 70 and reads TONIGHT\'S PROGRAMME in Bungee red', () => {
  assert.match(title, /viewBox="0 0 600 70"/);
  assert.ok(title.includes('TONIGHT&apos;S PROGRAMME'));
  assert.deepEqual(texts(title), ["TONIGHT'S PROGRAMME"]);
  assert.match(ruleFor(title, 'tt', 'font-family'), /'Bungee'/);
  assert.equal(ruleFor(title, 'tt', 'fill'), '#b8412c');
  assert.match(title, /<(?:rect|path)\b[^>]*fill="#f3e7cf"/);
});

test('title starbursts twinkle with keyframes that never start at opacity 0', () => {
  const kf = /@keyframes\s+twinkle\s*\{([\s\S]*?\})\s*\}/.exec(title);
  assert.ok(kf, 'twinkle keyframes');
  for (const rule of kf[1].matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    assert.doesNotMatch(rule[2], /opacity\s*:\s*0(?![\d.])/, `${rule[1]} sets opacity 0`);
  }
  const stars = [...title.matchAll(/class="star"/g)].length;
  assert.ok(stars >= 2, `${stars} starbursts`);
  assert.match(title, /\.star\{[^}]*animation:\s*twinkle/);
});

test('title text and starbursts stay inside the viewBox with room around the text', () => {
  const { w, h } = box(title);
  const t = textEls(title)[0];
  assert.equal(sizeOf(title, t) >= 24, true);
  assert.ok(Number(/\by="([\d.]+)"/.exec(t.attrs)[1]) < h);
  for (const m of title.matchAll(/<g transform="translate\(([\d.]+) ([\d.]+)\)"><g class="star"/g)) {
    assert.ok(Number(m[1]) > 10 && Number(m[1]) < w - 10 && Number(m[2]) > 10 && Number(m[2]) < h - 10);
  }
});

test('measured: the title text sits between the starbursts at its real Bungee width', { skip: SKIP_WIDTH }, () => {
  const t = textEls(title)[0];
  const w = lineWidth(title, t);
  const left = 300 - w / 2;
  const right = 300 + w / 2;
  assert.ok(w > 200, `title width ${w}`);
  const baseline = Number(/\by="([\d.]+)"/.exec(t.attrs)[1]);
  const size = sizeOf(title, t);
  for (const m of title.matchAll(/<g transform="translate\(([\d.]+) ([\d.]+)\)"><g class="star"[^>]*><path d="([^"]+)"/g)) {
    const [cx, cy] = [Number(m[1]), Number(m[2])];
    const pts = [...m[3].matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((p) => [Number(p[1]), Number(p[2])]);
    const rx = Math.max(...pts.map((p) => Math.abs(p[0])));
    const ry = Math.max(...pts.map((p) => Math.abs(p[1])));
    if (cy + ry < baseline - size || cy - ry > baseline + size * 0.25) continue; // not level with the text
    if (cx < 300) assert.ok(left > cx + rx, `text starts at ${left.toFixed(1)}, star ends at ${cx + rx}`);
    else assert.ok(right < cx - rx, `text ends at ${right.toFixed(1)}, star starts at ${cx - rx}`);
  }
});

// ---- all ----

test('title, all four slots and the play strip pass checkSvg, have no SMIL or script, and are under 150000 bytes', () => {
  assert.equal(content.slots.length, 4);
  for (const [key, svg] of Object.entries(all)) {
    assert.deepEqual(checkSvg(svg), [], key);
    assert.ok(bytes(svg) < 150000, `${key}: ${bytes(svg)}`);
    assert.doesNotMatch(svg, /<animate|<set\b|<script|<foreignObject/, key);
    assert.match(svg, /role="img"/, key);
  }
});

test('special characters in a slot are escaped', () => {
  const svg = renderSlot({ ...content.slots[3], name: 'A & B <c>', desc: 'x & y "quoted" <b>', chips: ['R&D'], extras: [{ label: 'L&L', text: 'a < b' }] });
  assert.ok(svg.includes('A &amp; B &lt;c&gt;'));
  assert.ok(svg.includes('R&amp;D'));
  assert.ok(svg.includes('L&amp;L'), 'extras label escaped');
  assert.ok(svg.includes('a &lt; b'), 'extras text escaped');
  assert.deepEqual(checkSvg(svg), []);
  assert.doesNotMatch(svg, /<b>|<c>/);
});
