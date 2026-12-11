import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderProgrammeTitle, renderSlot } from '../src/programme.mjs';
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
    text: unesc(m[2].replace(/<[^>]+>/g, '')),
  }));
const texts = (svg) => textEls(svg).map((t) => t.text);

const css = (svg) => svg.match(/<style>([\s\S]*?)<\/style>/)[1];
const ruleFor = (svg, cls, prop) =>
  new RegExp(`\\.${cls}\\{[^}]*${prop}:\\s*([^;}]+)`).exec(css(svg))?.[1].trim();
const sizeOf = (svg, el) => {
  const inline = /font-size\s*[:=]\s*"?([\d.]+)/.exec(el.attrs);
  if (inline) return Number(inline[1]);
  for (const c of el.cls) {
    const s = ruleFor(svg, c, 'font-size');
    if (s) return Number(parseFloat(s));
  }
  return undefined;
};
const isChip = (el) => el.cls.includes('chip');
const faces = (svg) => [...svg.matchAll(/font-family:'([^']+)';src/g)].map((m) => m[1]);
const box = (svg) => {
  const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg).map(Number);
  return { w, h };
};
const attr = (tag, n) => Number(new RegExp(`\\b${n}="(-?[\\d.]+)"`).exec(tag)?.[1]);

const title = renderProgrammeTitle();
const slots = Object.fromEntries(content.slots.map((s) => [s.slug, renderSlot(s)]));
const all = { title, ...slots };
const moss = slots['moss-run'];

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

test('each extras label appears bold with a colon, then its text', () => {
  for (const s of content.slots) {
    const svg = slots[s.slug];
    for (const x of s.extras) {
      assert.ok(texts(svg).some((t) => t.startsWith(`${x.label}: `)), `${s.slug}: "${x.label}: "`);
      assert.ok(svg.includes(`>${x.label}: </tspan>`) || svg.includes(`>${x.label}:</tspan>`), `${s.slug}: bold tspan for ${x.label}`);
    }
    assert.match(svg, /<tspan\b[^>]*class="lb"/);
    assert.equal(ruleFor(svg, 'lb', 'font-family'), "'Josefin Sans Bold'");
  }
});

test('all non-chip <text> font sizes are >= 18; body text (desc, extras) is 20; the name is >= 24', () => {
  for (const [key, svg] of Object.entries(slots)) {
    const els = textEls(svg);
    assert.ok(els.length > 0, key);
    for (const el of els) {
      const size = sizeOf(svg, el);
      assert.ok(size !== undefined, `${key}: no size for ${el.attrs}`);
      if (!isChip(el)) assert.ok(size >= 18, `${key}: ${el.text} is ${size}`);
      if (el.cls.includes('body')) assert.equal(size, 20, `${key}: body`);
      if (el.cls.includes('nm')) assert.ok(size >= 24, `${key}: name ${size}`);
    }
    // no font-size anywhere in the CSS below 14
    for (const m of css(svg).matchAll(/font-size:\s*([\d.]+)px/g)) assert.ok(Number(m[1]) >= 14, `${key}: css ${m[1]}`);
  }
});

test('chips are Space Mono, teal and at least 14; they are the only text below 18', () => {
  for (const [key, svg] of Object.entries(slots)) {
    const chips = textEls(svg).filter(isChip);
    assert.ok(chips.length >= 1, key);
    assert.equal(ruleFor(svg, 'chip', 'font-family'), "'Space Mono'");
    assert.equal(ruleFor(svg, 'chip', 'fill'), '#1f7a8c');
    for (const el of chips) assert.ok(sizeOf(svg, el) >= 14, `${key}: chip ${sizeOf(svg, el)}`);
    for (const el of textEls(svg).filter((e) => !isChip(e))) assert.ok(sizeOf(svg, el) >= 18);
  }
});

test('no desc/extras line is longer than 44 characters (label included)', () => {
  for (const [key, svg] of Object.entries(slots)) {
    for (const el of textEls(svg).filter((e) => e.cls.includes('body'))) {
      assert.ok(el.text.length <= 44, `${key}: ${el.text.length}: ${el.text}`);
    }
  }
});

test('desc wraps exactly like wrapText(desc, 44)', () => {
  for (const s of content.slots) {
    const lines = textEls(slots[s.slug]).filter((e) => e.cls.includes('body')).map((e) => e.text);
    const want = wrapText(s.desc, 44);
    assert.deepEqual(lines.slice(0, want.length), want, s.slug);
  }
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
    assert.match(svg, /<rect\b[^>]*class="paper"[^>]*fill="#f3e7cf"/, key);
    assert.match(svg, /<line\b[^>]*class="rule"[^>]*stroke-dasharray="[\d ,.]+"/, key);
    assert.match(svg, /<rect\b[^>]*fill="url\(#dots\)"/, key);
  }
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

test('each slot embeds only the fonts it uses', () => {
  for (const [key, svg] of Object.entries(slots)) {
    const used = [...css(svg).matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual([...faces(svg)].sort(), [...new Set(used)].sort(), key);
  }
  assert.deepEqual(faces(title).sort(), ['Bungee']);
});

// ---- Moss-Run ----

test('Moss-Run keeps the curly quotes and has a red drawn PLAY IT NOW triangle', () => {
  assert.ok(texts(moss).join(' ').includes('“Moss-Run”'));
  assert.ok(texts(moss).includes('PLAY IT NOW'));
  assert.match(moss, /<(?:polygon|path)\b[^>]*class="tri"[^>]*fill="#b8412c"/);
  const play = textEls(moss).find((e) => e.text === 'PLAY IT NOW');
  assert.equal(ruleFor(moss, play.cls[0], 'fill'), '#b8412c');
  for (const t of texts(moss)) assert.doesNotMatch(t, /[▶►▸●◆✉]/, t);
});

test('only Moss-Run has PLAY IT NOW or a triangle', () => {
  for (const [key, svg] of Object.entries(slots)) {
    if (key === 'moss-run') continue;
    assert.ok(!svg.includes('PLAY IT NOW'), key);
    assert.doesNotMatch(svg, /class="tri"/, key);
  }
});

test('no slot is a link and none has a glyph symbol in text', () => {
  for (const [key, svg] of Object.entries({ title, ...slots })) {
    assert.doesNotMatch(svg, /<a\b|href=/, key);
    for (const t of texts(svg)) assert.doesNotMatch(t, /[▶●◆✉★]/, key);
  }
});

// ---- title ----

test('title is 600 x 70 and reads TONIGHT\'S PROGRAMME in Bungee red', () => {
  assert.match(title, /viewBox="0 0 600 70"/);
  assert.ok(title.includes('TONIGHT&apos;S PROGRAMME'));
  assert.deepEqual(texts(title), ["TONIGHT'S PROGRAMME"]);
  assert.match(ruleFor(title, 'tt', 'font-family'), /'Bungee'/);
  assert.equal(ruleFor(title, 'tt', 'fill'), '#b8412c');
  assert.match(title, /<rect\b[^>]*fill="#f3e7cf"/);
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

// ---- all ----

test('title and all four slots pass checkSvg, have no SMIL or script, and are under 150000 bytes', () => {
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
  assert.deepEqual(checkSvg(svg), []);
  assert.doesNotMatch(svg, /<b>|<c>/);
});
