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
  assert.match(svg, /width="900"/);
  assert.match(svg, /height="300"/);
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
  assert.doesNotMatch(svg, /@keyframes blink\s*\{\s*(0%|from)[^}]*opacity\s*:\s*0/);
  assert.deepEqual(checkSvg(svg).filter((p) => p === 'hidden-first-frame'), []);
});

test('text is ASCII only (fits the embedded font subsets)', () => {
  for (const t of texts()) assert.match(t, /^[\x20-\x7e]+$/, t);
});

test('embeds only the three fonts the header uses', () => {
  const faces = [...svg.matchAll(/@font-face\{font-family:'([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(faces, ['Bungee', 'Righteous', 'Space Mono']);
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
