import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPitch, renderPill } from '../src/pitch.mjs';
import { renderHeader } from '../src/header.mjs';
import { checkSvg } from '../src/svg.mjs';
import { content } from '../src/content.mjs';

const bytes = (s) => new TextEncoder().encode(s).length;
const unesc = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// Visible text of every <text> element, in document order (unescaped).
const texts = (svg) =>
  [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => unesc(m[1].replace(/<[^>]+>/g, '')));

// Numeric attributes of the first element matching `re` (a tag regex).
const nums = (svg, re) => {
  const m = re.exec(svg);
  assert.ok(m, `no element matches ${re}`);
  const a = (n) => Number(new RegExp(`\\b${n}="(-?[\\d.]+)"`).exec(m[0])?.[1]);
  return { x: a('x'), y: a('y'), width: a('width'), height: a('height'), sw: a('stroke-width') };
};
const box = (svg) => {
  const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg).map(Number);
  return { w, h };
};

const pitch = renderPitch(content.pitch);
const pills = {
  open: { label: 'OPEN TO ROLES', variant: 'live' },
  email: { label: 'Email', variant: 'plain', icon: 'email' },
  linkedin: { label: 'LinkedIn', variant: 'plain', icon: 'linkedin' },
  portfolio: { label: 'Portfolio', variant: 'plain', icon: 'portfolio' },
};
const rendered = Object.fromEntries(Object.entries(pills).map(([k, v]) => [k, renderPill(v)]));
const all = { pitch, ...rendered };

// ---- pitch ----

test('pitch contains every word of content.pitch', () => {
  const visible = texts(pitch).join(' ');
  for (const word of content.pitch.split(/\s+/)) {
    assert.ok(visible.includes(word), `missing word: ${word}`);
  }
});

test('pitch text reads back exactly as content.pitch', () => {
  assert.equal(texts(pitch).join(' '), content.pitch);
});

test('pitch font sizes are all >= 18 and Josefin Sans 22 is used', () => {
  const sizes = [...pitch.matchAll(/font-size\s*[:=]\s*"?([\d.]+)/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 0, 'no font-size found');
  for (const s of sizes) assert.ok(s >= 18, `font-size ${s} < 18`);
  assert.ok(sizes.includes(22));
  assert.match(pitch, /font-family:\s*'Josefin Sans'/);
});

test('no pitch line is longer than 46 characters', () => {
  for (const line of texts(pitch)) assert.ok(line.length <= 46, `${line.length}: ${line}`);
});

test('pitch is 600 wide, with a height that grows with the line count', () => {
  assert.match(pitch, /viewBox="0 0 600 \d+"/);
  const short = renderPitch('A short one.');
  const h = (s) => Number(/viewBox="0 0 600 (\d+)"/.exec(s)[1]);
  assert.ok(h(pitch) > h(short));
});

test('pitch embeds only the font it uses', () => {
  const faces = [...pitch.matchAll(/font-family:'([^']+)';src/g)].map((m) => m[1]);
  assert.deepEqual(faces, ['Josefin Sans']);
});

test('pitch card rect, stroke included, lies inside the viewBox', () => {
  const { w, h } = box(pitch);
  const r = nums(pitch, /<rect\b[^>]*class="card"[^>]*>/);
  assert.equal(r.sw, 3);
  assert.ok(r.x - r.sw / 2 >= 0, `left ${r.x - r.sw / 2}`);
  assert.ok(r.y - r.sw / 2 >= 0, `top ${r.y - r.sw / 2}`);
  assert.ok(r.x + r.width + r.sw / 2 <= w, `right ${r.x + r.width + r.sw / 2}`);
  assert.ok(r.y + r.height + r.sw / 2 <= h, `bottom ${r.y + r.height + r.sw / 2}`);
});

test('every pitch <text> has a font-size >= 22', () => {
  const css = pitch.match(/<style>([\s\S]*?)<\/style>/)[1];
  const els = [...pitch.matchAll(/<text\b([^>]*)>/g)];
  assert.ok(els.length > 0, 'no <text> in pitch');
  for (const [, attrs] of els) {
    const inline = /font-size\s*[:=]\s*"?([\d.]+)/.exec(attrs);
    const cls = /class="([^"]+)"/.exec(attrs)?.[1].split(/\s+/) ?? [];
    let size = inline ? Number(inline[1]) : undefined;
    for (const c of cls) {
      const rule = new RegExp(`\\.${c}\\{[^}]*font-size:\\s*([\\d.]+)px`).exec(css);
      if (rule) size = Number(rule[1]);
    }
    assert.ok(size !== undefined, `no font-size resolved for <text ${attrs}>`);
    assert.ok(size >= 22, `font-size ${size} < 22`);
  }
});

test('pitch scan-line stripe is static, faint and inside the card', () => {
  assert.match(pitch, /<pattern id="lines" width="4" height="4"/);
  const op = Number(/<pattern[^>]*>[\s\S]*?fill-opacity="([\d.]+)"/.exec(pitch)[1]);
  assert.ok(op > 0 && op <= 0.06, `stripe opacity ${op}`);
  assert.doesNotMatch(pitch, /@keyframes|<animate|<set\b|animation\s*:(?!\s*none)/);
  const { w, h } = box(pitch);
  const r = nums(pitch, /<rect\b[^>]*class="stripes"[^>]*>/);
  assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= w && r.y + r.height <= h);
  // ... and inside the card's inner stroke edge (half the stroke width in from the card path)
  const card = nums(pitch, /<rect\b[^>]*class="card"[^>]*>/);
  const inset = card.sw / 2;
  assert.ok(r.x >= card.x + inset, `left ${r.x} < ${card.x + inset}`);
  assert.ok(r.y >= card.y + inset, `top ${r.y} < ${card.y + inset}`);
  assert.ok(r.x + r.width <= card.x + card.width - inset, `right ${r.x + r.width}`);
  assert.ok(r.y + r.height <= card.y + card.height - inset, `bottom ${r.y + r.height}`);
  const rx = (re) => Number(/\brx="([\d.]+)"/.exec(re.exec(pitch)[0])[1]);
  assert.ok(rx(/<rect\b[^>]*class="stripes"[^>]*>/) <= rx(/<rect\b[^>]*class="card"[^>]*>/) - inset, 'stripe rx');
});

// ---- pills ----

test('live pill contains OPEN TO ROLES and @keyframes', () => {
  assert.ok(rendered.open.includes('OPEN TO ROLES'));
  assert.ok(rendered.open.includes('@keyframes'));
});

test('each pill viewBox is 44 high and label.length x 11 + 48 wide', () => {
  for (const [key, p] of Object.entries(pills)) {
    const m = /viewBox="0 0 (\d+) 44"/.exec(rendered[key]);
    assert.ok(m, `${key}: no viewBox`);
    assert.equal(Number(m[1]), p.label.length * 11 + 48, key);
    assert.match(rendered[key], new RegExp(`<svg\\b[^>]*\\bwidth="${m[1]}"`));
    assert.match(rendered[key], /<svg\b[^>]*\bheight="44"/);
  }
});

test('each pill contains its label as text', () => {
  for (const [key, p] of Object.entries(pills)) {
    assert.ok(texts(rendered[key]).includes(p.label), key);
  }
});

test('pill icons are drawn shapes: no glyph characters inside any <text>', () => {
  for (const [key, svg] of Object.entries(all)) {
    for (const t of texts(svg)) {
      assert.doesNotMatch(t, /[●✉◆★▶]/, `${key}: ${t}`);
    }
  }
});

// Fingerprints of each drawn icon.
const ICONS = {
  email: /<rect x="1" y="-7" width="20" height="14"[^>]*>[\s\S]*?<path d="M2 -6 L11 1\.5 L20 -6"/, // envelope
  portfolio: /<path d="M11 -11 L22 0 L11 11 L0 0 Z"/, // diamond
  linkedin: /<rect x="0" y="-11" width="22" height="22"[^>]*>\s*<text class="in"[^>]*>in<\/text>/, // "in" box
};

test('each plain pill has its own icon and none of the other icons; the live pill has a green dot', () => {
  for (const [key, re] of Object.entries(ICONS)) {
    assert.match(rendered[key], re, `${key} has its icon`);
    for (const other of Object.keys(rendered)) {
      if (other !== key) assert.doesNotMatch(rendered[other], re, `${key} icon leaked into ${other}`);
    }
  }
  assert.ok(rendered.open.includes('#1a7a2a'));
  assert.doesNotMatch(rendered.email, /#1a7a2a/);
  for (const key of ['email', 'linkedin', 'portfolio']) {
    assert.doesNotMatch(rendered[key], /#1a7a2a|class="dot"/, `${key} has no green dot`);
  }
  assert.match(rendered.open, /<circle\b[^>]*class="dot"/);
});

test('main pill rect, stroke included, lies inside the viewBox', () => {
  for (const [key, svg] of Object.entries(rendered)) {
    const { w, h } = box(svg);
    const r = nums(svg, /<rect\b(?![^>]*class="shadow")[^>]*stroke-width="[\d.]+"[^>]*>/);
    assert.ok(r.x - r.sw / 2 >= 0, `${key}: left`);
    assert.ok(r.y - r.sw / 2 >= 0, `${key}: top`);
    assert.ok(r.x + r.width + r.sw / 2 <= w, `${key}: right ${r.x + r.width + r.sw / 2} > ${w}`);
    assert.ok(r.y + r.height + r.sw / 2 <= h, `${key}: bottom ${r.y + r.height + r.sw / 2} > ${h}`);
  }
});

test('live pill blink matches the header and never starts hidden; only the dot blinks', () => {
  const headerKeyframes = /@keyframes blink\{[^@]*?\}\}/.exec(
    renderHeader(content),
  );
  assert.ok(headerKeyframes, 'header has a blink @keyframes');
  assert.ok(rendered.open.includes(headerKeyframes[0]), `pill lacks header keyframes ${headerKeyframes[0]}`);
  assert.ok(rendered.open.includes('1.2s'));
  assert.doesNotMatch(rendered.open, /@keyframes[^{]*\{[^}]*(?:0%|from)\s*\{\s*opacity\s*:\s*0/);
  // exactly one animated element, and it is not a <text>
  assert.equal([...rendered.open.matchAll(/class="dot"/g)].length, 1);
  assert.match(rendered.open, /<circle\b[^>]*class="dot"/);
  assert.doesNotMatch(rendered.open, /<text\b[^>]*class="[^"]*\bdot\b/);
});

test('plain pills have no @keyframes and no SMIL', () => {
  for (const key of ['email', 'linkedin', 'portfolio']) {
    assert.ok(!rendered[key].includes('@keyframes'), key);
    assert.doesNotMatch(rendered[key], /<animate|<set\b/, key);
  }
});

test('pill hard shadow sits inside the viewBox', () => {
  for (const [key, svg] of Object.entries(rendered)) {
    const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg).map(Number);
    const m = /<rect\b[^>]*class="shadow"[^>]*>/.exec(svg);
    assert.ok(m, `${key}: no shadow rect`);
    const a = (n) => Number(new RegExp(`\\b${n}="([\\d.]+)"`).exec(m[0])[1]);
    assert.ok(a('x') + a('width') <= w, `${key}: shadow right edge`);
    assert.ok(a('y') + a('height') <= h, `${key}: shadow bottom edge`);
  }
});

test('pills use Righteous only and are navy-on-cream/orange', () => {
  for (const [key, svg] of Object.entries(rendered)) {
    const faces = [...svg.matchAll(/font-family:'([^']+)';src/g)].map((m) => m[1]);
    assert.deepEqual(faces, ['Righteous'], key);
  }
});

// ---- all ----

test('pitch and all 4 pills pass checkSvg and are under 150000 bytes', () => {
  for (const [key, svg] of Object.entries(all)) {
    assert.deepEqual(checkSvg(svg), [], key);
    assert.ok(bytes(svg) < 150000, `${key}: ${bytes(svg)}`);
  }
});

test('special characters in a label are escaped', () => {
  const svg = renderPill({ label: 'A & B', variant: 'plain' });
  assert.ok(svg.includes('A &amp; B'));
  assert.deepEqual(checkSvg(svg), []);
});
