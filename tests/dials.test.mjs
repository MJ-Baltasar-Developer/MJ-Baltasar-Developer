import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDials, fullScale, restAngle } from '../src/dials.mjs';
import { checkSvg } from '../src/svg.mjs';

const bytes = (s) => new TextEncoder().encode(s).length;
const unesc = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const textEls = (svg) =>
  [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map((m) => ({
    attrs: m[1],
    cls: /class="([^"]+)"/.exec(m[1])?.[1].split(/\s+/) ?? [],
    text: unesc(m[2].replace(/<[^>]+>/g, '')),
  }));
const css = (svg) => svg.match(/<style>([\s\S]*?)<\/style>/)[1];
const faces = (svg) => [...svg.matchAll(/font-family:'([^']+)';src/g)].map((m) => m[1]);
const needleAngles = (svg) =>
  [...svg.matchAll(/class="needle" style="transform:rotate\((-?[\d.]+)deg\)/g)].map((m) => Number(m[1]));

// Bungee digit advances per 1000 em, read with fontTools from assets/fonts/bungee.woff2
const BUNGEE_DIGIT = [727, 601, 639, 637, 709, 647, 693, 627, 711, 693];

const stats = { projects: 4, releases: 7, languages: 9 };
const svg = renderDials(stats);

test('plan test: shows 4, 7, 9 and the three labels, and passes checkSvg', () => {
  const texts = textEls(svg).map((t) => t.text);
  for (const t of ['4', '7', '9', 'PUBLIC PROJECTS', 'RELEASES SHIPPED', 'LANGUAGES']) {
    assert.ok(texts.includes(t), `missing text ${t}`);
  }
  assert.deepEqual(checkSvg(svg), []);
});

test('900 x 170, under 150 KB, only the fonts it uses', () => {
  assert.match(svg, /viewBox="0 0 900 170"/);
  assert.ok(bytes(svg) < 150000, `${bytes(svg)} bytes`);
  assert.deepEqual(faces(svg).sort(), ['Bungee', 'Space Mono']);
  assert.ok(!/Righteous|Josefin|Space Mono Bold/.test(css(svg).replace(/base64,[^)]*/g, '')));
});

test('numbers are Bungee orange and big, labels are Space Mono sky and at least 18', () => {
  const nums = textEls(svg).filter((t) => t.cls.includes('num'));
  assert.deepEqual(nums.map((t) => t.text), ['4', '7', '9']);
  for (const n of nums) assert.ok(Number(/font-size="(\d+)"/.exec(n.attrs)[1]) >= 48, 'number size');
  assert.match(css(svg), /\.num\{font-family:'Bungee';fill:#e8712b\}/);
  const lab = /\.lab\{([^}]*)\}/.exec(css(svg))[1];
  assert.match(lab, /font-family:'Space Mono'/);
  assert.match(lab, /fill:#9fd3e0/);
  assert.ok(Number(/font-size:(\d+)px/.exec(lab)[1]) >= 18);
  assert.equal(textEls(svg).filter((t) => t.cls.includes('lab')).length, 3);
});

test('every number fits its zone, including 3 and 4 digits', () => {
  for (const v of [0, 8, 88, 888, 8888]) {
    const out = renderDials({ projects: v, releases: v, languages: v });
    const size = Number(/class="num"[^>]*font-size="(\d+)"/.exec(out)[1]);
    const em = [...String(v)].reduce((sum, d) => sum + BUNGEE_DIGIT[Number(d)], 0) / 1000;
    assert.ok(size * em <= 124, `${v} at size ${size} is ${size * em} wide`);
    assert.deepEqual(checkSvg(out), []);
  }
});

test('input validation throws on missing, negative, fractional and non-number values', () => {
  const bad = [undefined, null, -1, 1.5, NaN, Infinity, '4', 2 ** 60, {}, []];
  for (const key of Object.keys(stats)) {
    assert.throws(() => renderDials({ ...stats, [key]: undefined }), TypeError, `${key} missing`);
    for (const v of bad) assert.throws(() => renderDials({ ...stats, [key]: v }), TypeError, `${key}=${String(v)}`);
  }
  for (const input of [undefined, null, 5, 'x']) assert.throws(() => renderDials(input), TypeError);
  assert.doesNotThrow(() => renderDials({ projects: 0, releases: 0, languages: 0 }));
});

test('a large value keeps the needle inside its arc', () => {
  for (const v of [0, 1, 10, 11, 20, 21, 99, 250, 5000]) {
    const out = renderDials({ projects: v, releases: v, languages: v });
    const angles = needleAngles(out);
    assert.equal(angles.length, 3);
    for (const a of angles) assert.ok(a >= -135 && a <= 135, `${v}: needle at ${a}`);
    for (const min of [10, 20]) assert.ok(fullScale(v, min) >= v && fullScale(v, min) >= min);
    assert.ok(restAngle(v, 10) <= 135);
  }
  const big = renderDials({ projects: 250, releases: 250, languages: 250 });
  assert.ok(textEls(big).some((t) => t.text === '250'), 'actual number still shown');
  assert.ok(needleAngles(big)[0] > -135, 'needle moved off zero');
});

test('needle angle follows the value: zero rests at the start, full scale at the end', () => {
  assert.deepEqual(needleAngles(renderDials({ projects: 0, releases: 0, languages: 0 })), [-135, -135, -135]);
  assert.deepEqual(needleAngles(renderDials({ projects: 10, releases: 20, languages: 10 })), [135, 135, 135]);
  const [a, b] = needleAngles(renderDials({ projects: 5, releases: 5, languages: 5 }));
  assert.equal(a, 0); // 5 of 10
  assert.ok(b < a); // 5 of 20
});

test('the resting rotation is the needle\'s own style; the keyframes only say where it starts', () => {
  const style = css(svg);
  const kf = /@keyframes sweep\{([\s\S]*)\}\s*$/m.exec(style)[1];
  assert.match(kf, /from\{transform:rotate\(-135deg\)\}/);
  assert.ok(!/\bto\b|\d+%/.test(kf), 'no end keyframe: the end is the resting rotation');
  assert.match(style, /\.needle\{[^}]*\bbackwards\b/);
  assert.ok(!/infinite/.test(style), 'sweeps once');
  assert.ok(!/<animate/.test(svg), 'no SMIL');
  assert.match(svg, /prefers-reduced-motion: reduce\) \{ \* \{ animation: none !important; \} \}/);
});

test('the keyframes do not hide any text: nothing animates opacity and text is never animated', () => {
  assert.ok(!/opacity\s*:\s*0(?![\d.])/.test(css(svg)));
  const kf = [...css(svg).matchAll(/@keyframes[^{]+\{([\s\S]*?\}\s*)\}/g)].map((m) => m[1]).join('\n');
  assert.ok(!/opacity|visibility|display/.test(kf));
  for (const t of svg.match(/<text\b[^>]*>/g)) assert.ok(!/style=|animation/.test(t), t);
  assert.ok(!/<g[^>]*class="(?:num|lab)/.test(svg));
  assert.deepEqual(checkSvg(svg), []);
});

test('well-formed XML: tags balance and the stat text is escaped', () => {
  const opens = (svg.match(/<(?!\/|!|\?)[a-zA-Z][^>]*[^/]>/g) ?? []).length;
  const closes = (svg.match(/<\/[a-zA-Z]+>/g) ?? []).length;
  assert.equal(opens, closes);
  assert.ok(!/&(?!amp;|lt;|gt;|quot;|apos;)/.test(svg.replace(/base64,[^)]*/g, '')));
  assert.match(svg, /role="img"/);
  assert.match(svg, /<title>[^<]+<\/title>/);
  assert.match(svg, /<desc>[^<]*4 public projects, 7 releases shipped, 9 languages/);
});
