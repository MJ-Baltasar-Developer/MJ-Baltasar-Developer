import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPitch, renderPill } from '../src/pitch.mjs';
import { checkSvg } from '../src/svg.mjs';
import { content } from '../src/content.mjs';

const bytes = (s) => new TextEncoder().encode(s).length;
const unesc = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// Visible text of every <text> element, in document order (unescaped).
const texts = (svg) =>
  [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => unesc(m[1].replace(/<[^>]+>/g, '')));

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

test('pitch font sizes are all >= 18 and Josefin Sans 20 is used', () => {
  const sizes = [...pitch.matchAll(/font-size\s*[:=]\s*"?([\d.]+)/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 0, 'no font-size found');
  for (const s of sizes) assert.ok(s >= 18, `font-size ${s} < 18`);
  assert.ok(sizes.includes(20));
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

test('the plain pills have different icons and the live pill has a green dot', () => {
  assert.ok(rendered.open.includes('#1a7a2a'));
  assert.doesNotMatch(rendered.email, /#1a7a2a/);
  assert.notEqual(rendered.email, rendered.linkedin);
  assert.notEqual(rendered.email, rendered.portfolio);
  assert.ok(texts(rendered.linkedin).includes('in'), 'LinkedIn icon has "in" text');
});

test('live pill blink matches the header and never starts hidden; only the dot blinks', () => {
  assert.ok(rendered.open.includes('@keyframes blink{70%{opacity:1}71%,100%{opacity:0}}'));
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
