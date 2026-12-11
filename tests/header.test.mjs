import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderHeader } from '../src/header.mjs';
import { checkSvg } from '../src/svg.mjs';
import { content } from '../src/content.mjs';

const svg = renderHeader(content);
const bytes = (s) => new TextEncoder().encode(s).length;

// Visible text of every <text> element, in document order.
const texts = () => [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));

test('header contains the name, kicker, title and ON AIR', () => {
  assert.ok(svg.includes('MJ BALTASAR'));
  assert.ok(svg.includes('NOW PRESENTING'));
  assert.ok(svg.includes('Software Developer / Programmer'));
  assert.ok(svg.includes('ON AIR'));
});

test('header passes checkSvg', () => {
  assert.deepEqual(checkSvg(svg), []);
});

test('header has a 900 x 300 viewBox', () => {
  assert.match(svg, /viewBox="0 0 900 300"/);
  assert.match(svg, /<svg\b[^>]*\bwidth="900"/);
  assert.match(svg, /<svg\b[^>]*\bheight="300"/);
});

test('header has feTurbulence grain and CSS keyframes', () => {
  assert.ok(svg.includes('feTurbulence'));
  assert.ok(svg.includes('@keyframes'));
});

test('header is under 150000 bytes', () => {
  assert.ok(bytes(svg) < 150000, String(bytes(svg)));
});

test('SMIL is used only for the grain seed', () => {
  const smil = [...svg.matchAll(/<(animate\w*|set)\b([^>]*)>/g)];
  assert.ok(smil.length >= 1, 'grain seed animation missing');
  for (const [, tag, attrs] of smil) {
    assert.equal(tag, 'animate');
    assert.match(attrs, /attributeName="seed"/);
  }
});

test('grain seed steps through 3 values every 0.4 s', () => {
  const m = /<animate\b[^>]*attributeName="seed"[^>]*>/.exec(svg)[0];
  assert.match(m, /values="[^";]+;[^";]+;[^";]+"/);
  assert.match(m, /dur="1\.2s"/);
  assert.match(m, /calcMode="discrete"/);
});

test('name and its shadow are plain text layers with no filter', () => {
  const nameTexts = [...svg.matchAll(/<text\b([^>]*)>\s*MJ BALTASAR\s*<\/text>/g)];
  assert.ok(nameTexts.length >= 2, 'expected a duplicated text layer for the shadow');
  for (const [, attrs] of nameTexts) assert.ok(!/filter/i.test(attrs), attrs);
  assert.ok(svg.includes('#b8412c'), 'red shadow colour');
  // the shadow layers are decorative
  assert.ok(nameTexts.filter(([, a]) => /aria-hidden="true"/.test(a)).length >= 1);
});

test('the red shadow text comes before the cream name and is offset from it', () => {
  const layers = [...svg.matchAll(/<text\b([^>]*)>\s*MJ BALTASAR\s*<\/text>/g)].map(([, a]) => ({
    x: Number(/\bx="([\d.]+)"/.exec(a)[1]),
    y: Number(/\by="([\d.]+)"/.exec(a)[1]),
    fill: /\bfill="(#[0-9a-f]{6})"/i.exec(a)?.[1],
  }));
  const red = layers.findIndex((l) => l.fill === '#b8412c');
  const cream = layers.findIndex((l) => l.fill === '#f3e7cf');
  assert.ok(red >= 0, 'red shadow layer');
  assert.ok(cream >= 0, 'cream name layer');
  assert.ok(red < cream, 'shadow must be drawn first so the cream name sits on top');
  assert.ok(layers[red].x > layers[cream].x && layers[red].y > layers[cream].y, 'shadow is offset down and right');
});

test('the starburst has 30 rays', () => {
  const d = /<path d="([^"]+)"/.exec(svg)[1];
  assert.equal((d.match(/M0 0/g) || []).length, 30);
  assert.equal((d.match(/Z/g) || []).length, 30);
});

test('cabinet and rim colours are used on the frame', () => {
  assert.match(svg, /<rect\b[^>]*fill="#3a2a20"[^>]*stroke="#6b4a33"/);
});

test('the ON AIR group blinks every 1.2 s', () => {
  assert.match(svg, /\.air\{[^}]*animation:blink 1\.2s\b/);
  const g = /<g class="air">([\s\S]*?)<\/g>/.exec(svg);
  assert.ok(g, 'a group with class air');
  assert.ok(g[1].includes('>ON AIR</text>'), 'the air group holds the ON AIR text');
  assert.match(g[1], /<circle\b[^>]*fill="#b8412c"/);
  assert.ok(!svg.includes('#e23b2a'), 'off-palette red');
});

test('no CSS filter or text-shadow is applied to text classes', () => {
  assert.ok(!/text-shadow/.test(svg));
  for (const [, attrs] of svg.matchAll(/<text\b([^>]*)>/g)) assert.ok(!/filter\s*[=:]/.test(attrs), attrs);
});

test('ON AIR dot is a drawn circle, not a glyph', () => {
  assert.ok(!svg.includes('●'));
  assert.match(svg, /<circle\b/);
});

test('the ON AIR blink starts visible', () => {
  assert.match(svg, /@keyframes blink/);
  const kf = /@keyframes blink\s*\{([\s\S]*?\})\s*\}/.exec(svg);
  assert.ok(kf, 'blink keyframes');
  assert.doesNotMatch(kf[1], /(?:^|[}\s])(?:0%|from)\s*[,{][^}]*opacity\s*:\s*0/);
  assert.match(kf[1], /70%\s*\{opacity:1\}/);
  assert.match(kf[1], /71%,100%\s*\{opacity:0\}/);
  assert.deepEqual(checkSvg(svg).filter((p) => p === 'hidden-first-frame'), []);
});

test('text is ASCII only (fits the embedded font subsets)', () => {
  for (const t of texts()) assert.match(t, /^[\x20-\x7e]+$/, t);
});

test('embeds only the four font faces the header uses', () => {
  const faces = [...svg.matchAll(/@font-face\{font-family:'([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(faces, ['Bungee', 'Righteous', 'Space Mono', 'Space Mono Bold']);
  const used = new Set([...svg.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]));
  for (const f of used) assert.ok(faces.includes(f), f);
});

test('no script, foreignObject or external reference', () => {
  assert.ok(!/<script|<foreignObject/i.test(svg));
  assert.ok(!/(?:href|src)\s*=\s*"(?!#)/i.test(svg));
  assert.ok(!/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(svg));
});

test('every text value is escaped', () => {
  const s = renderHeader({ name: 'A & B <x>', kicker: 'K "q"', title: 'T & U' });
  assert.ok(s.includes('A &amp; B &lt;x&gt;'));
  assert.ok(s.includes('K &quot;q&quot;'));
  assert.ok(s.includes('T &amp; U'));
  assert.ok(!s.includes('A & B'));
  assert.ok(!s.includes('<x>'));
  assert.deepEqual(checkSvg(s), []);
});
